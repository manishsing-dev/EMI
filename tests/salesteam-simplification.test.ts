import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { PGlite } from "@electric-sql/pglite";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";

test("SAlesTEam Complete Business Architecture Simplification E2E (PGlite)", async (t) => {
  const db = new PGlite({ extensions: { pgcrypto } });
  const ownerA = "20000000-0000-4000-8000-000000000001";
  const ownerB = "20000000-0000-4000-8000-000000000002";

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
  ('${ownerA}','owner-a@example.invalid',now()),
  ('${ownerB}','owner-b@example.invalid',now());
create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
set test.aal='aal2';
set demo.uid='${ownerA}';`,
    );

    const migrationFiles = readdirSync("supabase/migrations")
      .filter((f) => f.endsWith(".sql"))
      .sort();
    assert.ok(migrationFiles.includes("20261224010500_salesteam_canonical_retail.sql"));

    for (const file of migrationFiles) {
      await db.transaction((tx) =>
        tx.exec(readFileSync("supabase/migrations/" + file, "utf8")),
      );
    }

    const q = async (sql: string, params: unknown[] = []) =>
      (await db.query<any>(sql, params)).rows;

    const [{ id: shopA }] = await q(
      `insert into public.shops(name, branches) values ('Retail Alpha Shop', array['Main','North']) returning id`,
    );
    const [{ id: shopB }] = await q(
      `insert into public.shops(name, branches) values ('Retail Beta Shop', array['Main']) returning id`,
    );
    await q(`insert into public.members(shop, actor, role) values ($1,$2,'owner'),($3,$4,'owner')`, [
      shopA,
      ownerA,
      shopB,
      ownerB,
    ]);
    await db.exec(`set role authenticated;`);

    let custStandaloneId = "";
    let custGuarantorId = "";
    let deviceDirectId = "";
    let deviceStockId = "";
    let cashSaleId = "";
    let emiSaleId = "";
    let stockSaleId = "";

    await t.test("1-2. Customer without sale + masked phones + KYC/photo/signature upload", async () => {
      const [{ profile }] = await q(
        `select public.upsert_customer_profile($1, null, 'Kiran Patel', '9811110001', '9811110002', 'kiran@example.invalid', '12 MG Road', 'Shopkeeper', 'Verified VIP') as profile`,
        [shopA],
      );
      custStandaloneId = profile.id;
      assert.equal(profile.phone_tail, "0001");
      assert.equal(profile.alt_phone_tail, "0002");
      assert.equal(profile.occupation, "Shopkeeper");

      await assert.rejects(q(`select phone from public.customers`), { code: "42501" });
      await assert.rejects(q(`select alt_phone from public.customers`), { code: "42501" });

      const docPath1 = `${shopA}/${custStandaloneId}/11111111-1111-4111-8111-111111111111.jpg`;
      const docPath2 = `${shopA}/${custStandaloneId}/22222222-2222-4222-8222-222222222222.png`;
      await q(
        `select public.record_kyc_document($1,$2,$3,'profile_photo','image/jpeg',20480,null)`,
        [shopA, custStandaloneId, docPath1],
      );
      await q(
        `select public.record_kyc_document($1,$2,$3,'signature','image/png',10240,null)`,
        [shopA, custStandaloneId, docPath2],
      );
      const docs = await q(`select doc_type from public.kyc_documents where customer = $1 order by doc_type`, [
        custStandaloneId,
      ]);
      assert.deepEqual(
        docs.map((d) => d.doc_type),
        ["profile_photo", "signature"],
      );
    });

    await t.test("3. Central device master with specs & inventory movement log", async () => {
      const [{ id }] = await q(
        `select public.upsert_device_master($1,'Samsung','Galaxy A55','SERA55001','356938035643809',null,'Main',8,256,'Navy',2800000,500000,'2026-12-01','2027-12-01','new') as id`,
        [shopA],
      );
      deviceStockId = id;
      const [dev] = await q(
        `select ram_gb, storage_gb, color, condition, lifecycle_status from public.devices where id = $1`,
        [deviceStockId],
      );
      assert.equal(dev.ram_gb, 8);
      assert.equal(dev.storage_gb, 256);
      assert.equal(dev.color, "Navy");
      assert.equal(dev.lifecycle_status, "available");
    });

    await t.test("4. Cash sale with Inventory Management disabled requires NO financing agreement", async () => {
      const [{ enabled }] = await q(`select public.set_inventory_integration($1, false) as enabled`, [shopA]);
      assert.equal(enabled, false);

      const [{ res }] = await q(
        `select public.complete_retail_sale(
          $1, 'cash', $2, 'existing', 'Kiran Patel', '9811110001',
          null, null, null, null, null,
          'ad_hoc_sale', null, 'Nothing', 'Phone 2a', 'SERNP2A01', null, null, 'Main', 8, 128, 'Black', null,
          2500000, 100000, 0, 1000000, 1000000, 'upi', 'UPI-CASH-01',
          0, 0, 6, 'Flat', current_date, 'Kiran Patel', 'verified', null, false, null, null
        ) as res`,
        [shopA, custStandaloneId],
      );
      cashSaleId = res.sale_id;
      deviceDirectId = res.device_id;
      assert.equal(res.sale_type, "cash");
      assert.equal(res.agreement_id, null);

      const [{ cnt: agrCount }] = await q(`select count(*)::int as cnt from public.agreements where id = $1`, [
        cashSaleId,
      ]);
      assert.equal(agrCount, 0);

      const [sale] = await q(`select status, total_amount, paid_amount from public.sales where id = $1`, [
        cashSaleId,
      ]);
      assert.equal(sale.status, "active"); // 24000 total, 10000 paid -> 14000 partial remaining
      assert.equal(Number(sale.total_amount), 2400000);
      assert.equal(Number(sale.paid_amount), 1000000);

      const [{ cnt: invCount }] = await q(
        `select count(*)::int as cnt from public.sale_documents where sale_id = $1 and doc_kind = 'invoice'`,
        [cashSaleId],
      );
      assert.equal(invCount, 1);
    });

    await t.test("5-8. EMI sale w/ inventory off, inline minimal guarantor, reference vs guarantor distinction", async () => {
      const [{ res }] = await q(
        `select public.complete_retail_sale(
          $1, 'emi', $2, 'existing', 'Kiran Patel', '9811110001',
          null, null, null, null, null,
          'ad_hoc_sale', null, 'Redmi', 'Note 14', 'SERREDMI14', null, null, 'Main', 6, 128, 'Silver', null,
          1800000, 0, 0, 300000, 0, 'cash', null,
          0, 0, 3, 'Flat', current_date + 30, 'Kiran Patel', 'pending_scan', null, false, null,
          jsonb_build_object(
            'name', 'Meera Joshi',
            'phone', '9822220001',
            'relationship_type', 'Sibling',
            'role_kind', 'guarantor',
            'accepted', true,
            'acceptance_note', 'Verified ID & signed consent'
          )
        ) as res`,
        [shopA, custStandaloneId],
      );
      emiSaleId = res.sale_id;
      assert.equal(res.sale_type, "emi");
      assert.ok(res.agreement_id);
      assert.ok(res.sale_guarantor_id);

      const [sg] = await q(
        `select guarantor_customer_id, role_kind, accepted_at, acceptance_document_id from public.sale_guarantors where id = $1`,
        [res.sale_guarantor_id],
      );
      custGuarantorId = sg.guarantor_customer_id;
      assert.equal(sg.role_kind, "guarantor");
      assert.ok(sg.accepted_at);
      assert.ok(sg.acceptance_document_id);

      // Reference contact does NOT create legal guarantee obligation or require acceptance
      const [{ ref_id }] = await q(
        `select public.link_sale_guarantor($1, $2, null, 'Vijay Friend', '9833330001', 'Friend', 'reference', false, 'Emergency contact only', null) as ref_id`,
        [shopA, cashSaleId],
      );
      const [refRow] = await q(
        `select role_kind, accepted_at, acceptance_document_id from public.sale_guarantors where id = $1`,
        [ref_id],
      );
      assert.equal(refRow.role_kind, "reference");
      assert.equal(refRow.accepted_at, null);
      assert.equal(refRow.acceptance_document_id, null);

      // Legal guarantor without explicit acceptance is rejected
      await assert.rejects(
        q(
          `select public.link_sale_guarantor($1, $2, $3, null, null, 'Spouse', 'guarantor', false, null, null)`,
          [shopA, cashSaleId, custGuarantorId],
        ),
        { code: "22023" },
      );

      // Buyer cannot guarantee their own sale
      await assert.rejects(
        q(
          `select public.link_sale_guarantor($1, $2, $3, null, null, 'Self', 'guarantor', true, null, null)`,
          [shopA, cashSaleId, custStandaloneId],
        ),
        { code: "22023" },
      );
    });

    await t.test("6 & 9-10. Inventory enabled sale + customer multi-purchase + customer acting as guarantor", async () => {
      await q(`select public.set_inventory_integration($1, true)`, [shopA]);
      // Meera Joshi (who was created inline as guarantor!) buys her own phone from stock AND Kiran guarantees Meera's sale
      const [{ res }] = await q(
        `select public.complete_retail_sale(
          $1, 'cash', $2, 'existing', 'Meera Joshi', '9822220001',
          null, null, null, null, null,
          'inventory', $3, 'Samsung', 'Galaxy A55', 'SERA55001', null, null, 'Main', 8, 256, 'Navy', null,
          2800000, 0, 0, 2800000, 2800000, 'cash', 'CASH-STOCK-01',
          0, 0, 6, 'Flat', current_date, 'Meera Joshi', 'verified', null, false, null,
          jsonb_build_object(
            'customer_id', $4::text,
            'relationship_type', 'Sibling',
            'role_kind', 'guarantor',
            'accepted', true
          )
        ) as res`,
        [shopA, custGuarantorId, deviceStockId, custStandaloneId],
      );
      stockSaleId = res.sale_id;
      assert.equal(res.device_source, "inventory");

      // Customer Kiran now has 2 purchases AND is guarantor on 1 sale
      const [{ cnt: kiranPurchases }] = await q(
        `select count(*)::int as cnt from public.sales where shop = $1 and customer = $2`,
        [shopA, custStandaloneId],
      );
      assert.equal(kiranPurchases, 2);

      const [{ cnt: kiranGuarantees }] = await q(
        `select count(*)::int as cnt from public.sale_guarantors where shop = $1 and guarantor_customer_id = $2 and role_kind = 'guarantor'`,
        [shopA, custStandaloneId],
      );
      assert.equal(kiranGuarantees, 1);
    });

    await t.test("11-14. Partial payment, reversal, immutable ledger & full settlement", async () => {
      // Partial payment on Cash Sale (remaining 14,000 -> pay 4,000)
      const [{ p1 }] = await q(
        `select public.post_sale_payment($1, $2, 400000, 'CASH-PART-01', 'cash', null, 'Partial cash installment') as p1`,
        [shopA, cashSaleId],
      );
      // Reversal of that partial payment
      await q(
        `select public.post_sale_payment($1, $2, -400000, 'CASH-REV-01', 'cash', $3, 'Mistyped amount')`,
        [shopA, cashSaleId, p1],
      );
      // Ledger immutability check: direct DELETE/UPDATE rejected
      await assert.rejects(q(`delete from public.sale_payments where id = $1`, [p1]), { code: "42501" });

      // Full settlement of remaining 14,000
      await q(
        `select public.post_sale_payment($1, $2, 1400000, 'CASH-FINAL-01', 'upi', null, 'Final cash settlement')`,
        [shopA, cashSaleId],
      );
      const [settled] = await q(`select status, paid_amount, total_amount from public.sales where id = $1`, [
        cashSaleId,
      ]);
      assert.equal(settled.status, "completed");
      assert.equal(Number(settled.paid_amount), Number(settled.total_amount));

      // EMI full settlement via unified post_sale_payment syncs both entries & sales
      const [{ rem }] = await q(
        `select (select sum(amount) from public.installments where loan = $1)::bigint as rem`,
        [emiSaleId],
      );
      await q(
        `select public.post_sale_payment($1, $2, $3, 'EMI-SETTLE-01', 'upi', null, null)`,
        [shopA, emiSaleId, Number(rem)],
      );
      const [emiSale] = await q(`select status from public.sales where id = $1`, [emiSaleId]);
      assert.equal(emiSale.status, "completed");
    });

    await t.test("15-17. Return smartphone, preserve historical docs, and resell returned device", async () => {
      await q(`select public.return_cash_sale($1, $2, 'resalable', 'Customer upgraded within 7 days')`, [
        shopA,
        stockSaleId,
      ]);
      const [retDev] = await q(`select sold, lifecycle_status from public.devices where id = $1`, [deviceStockId]);
      assert.equal(retDev.sold, false);
      assert.equal(retDev.lifecycle_status, "returned");

      // Resell the same returned device cleanly to another buyer without losing prior sale history
      const [{ res: resale }] = await q(
        `select public.complete_retail_sale(
          $1, 'cash', null, 'new', 'Rohan Desai', '9844440001',
          null, null, null, null, null,
          'inventory', $2, 'Samsung', 'Galaxy A55', 'SERA55001', null, null, 'Main', 8, 256, 'Navy', null,
          2600000, 0, 0, 2600000, 2600000, 'upi', 'UPI-RESALE-01',
          0, 0, 6, 'Flat', current_date, 'Rohan Desai', 'verified', null, false, null, null
        ) as res`,
        [shopA, deviceStockId],
      );
      assert.ok(resale.sale_id);
      assert.notEqual(resale.sale_id, stockSaleId);

      // Historical sale + sale_documents remain preserved
      const [{ cnt: totalSalesOnPhone }] = await q(
        `select count(*)::int as cnt from public.sale_items where device_id = $1`,
        [deviceStockId],
      );
      assert.equal(totalSalesOnPhone, 2);
      const [{ cnt: docCount }] = await q(
        `select count(*)::int as cnt from public.sale_documents where sale_id in ($1, $2) and doc_kind = 'invoice'`,
        [stockSaleId, resale.sale_id],
      );
      assert.equal(docCount, 2);
    });

    await t.test("18. Cross-tenant RLS & RPC isolation blocks Shop B from accessing Shop A", async () => {
      await db.exec(`reset role; set demo.uid='${ownerB}'; set role authenticated;`);

      const visibleSales = await q(`select id from public.sales where shop = $1`, [shopA]);
      assert.equal(visibleSales.length, 0);

      await assert.rejects(
        q(`select public.upsert_customer_profile($1, null, 'Intruder', '9899990001')`, [shopA]),
        { code: "42501" },
      );
      await assert.rejects(
        q(`select public.link_sale_guarantor($1, $2, null, 'Intruder', '9899990002', 'Friend', 'reference', false, null, null)`, [
          shopA,
          cashSaleId,
        ]),
        { code: "42501" },
      );
      await assert.rejects(q(`select public.retail_snapshot($1)`, [shopA]), { code: "42501" });
    });

    await t.test("19. Migration reconciliation & snapshot parity check", async () => {
      await db.exec(`reset role; set demo.uid='${ownerA}'; set role authenticated;`);

      const [reconcile] = await q(`
        select
          (select count(*) from public.agreements where shop = $1)::int as agreements_cnt,
          (select count(*) from public.sales where shop = $1 and agreement_id is not null)::int as emi_sales_cnt,
          (select count(*) from public.entries where shop = $1)::int as entries_cnt,
          (select count(*) from public.sale_payments where shop = $1 and entry_id is not null)::int as synced_payments_cnt
      `, [shopA]);
      assert.equal(reconcile.agreements_cnt, reconcile.emi_sales_cnt);
      assert.equal(reconcile.entries_cnt, reconcile.synced_payments_cnt);

      const [{ snap }] = await q(`select public.retail_snapshot($1) as snap`, [shopA]);
      assert.ok(Array.isArray(snap.sales) && snap.sales.length >= 4);
      assert.ok(Array.isArray(snap.sale_guarantors) && snap.sale_guarantors.length >= 3);
      assert.ok(Array.isArray(snap.inventory_movements) && snap.inventory_movements.length >= 3);
    });
  } finally {
    await db.close();
  }
});
