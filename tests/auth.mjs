import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import { createServer } from "vite";
import { checkOwnerSales } from "./ui-controls.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { bootstrap } from "../admin-web/src/modules/data/lib/demo.ts";
const server = await createServer({
  mode: "auth-test",
  server: { watch: null, hmr: false, host: "127.0.0.1", port: 5201 },
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(
      "https://fixture.invalid",
    ),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(
      "sb_publishable_fixture",
    ),
  },
});
await server.listen();
const browser = await chromium.launch(
  process.env.TEST_BROWSER_PATH
    ? { executablePath: process.env.TEST_BROWSER_PATH }
    : { channel: "msedge" },
);
const db = new PGlite({ extensions: { pgcrypto } });
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(15000);
  const user = {
    id: "00000000-0000-4000-8000-000000000111",
    email: "owner@example.invalid",
    aud: "authenticated",
    role: "authenticated",
    app_metadata: {},
    user_metadata: {},
    factors: [],
  };
  const factor = {
    id: "00000000-0000-4000-8000-000000000222",
    factor_type: "totp",
    status: "verified",
  };
  // Apply the same files used on a new project, without the demo shop or seed.
  const sql = (path) => readFileSync("supabase/" + path, "utf8");
  await db.exec(
    bootstrap +
      `
    create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz);
    create schema storage;
    create table storage.buckets(id text primary key,name text,public boolean,file_size_limit integer,allowed_mime_types text[]);
    create table storage.objects(bucket_id text,name text);
    alter table storage.objects enable row level security;
    create function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('aal',current_setting('test.aal')) $$;
    set test.aal='aal1';
    set demo.uid='${user.id}';
    insert into auth.users(id,email,email_confirmed_at) values ('${user.id}','owner@example.invalid',now()),('${factor.id}','cashier@example.invalid',now());
  `,
  );
  for (const name of readdirSync("supabase/migrations")
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    await db.transaction((tx) => tx.exec(sql("migrations/" + name)));
  }
  await db.exec(`insert into shops(name) values('Fixture shop');
    insert into emilock_private.pending_owners(shop,email) select id,'owner@example.invalid' from shops;`);
  const rows = async (query, params = []) =>
    (await db.query(query, params)).rows;
  const [{ id: shop }] = await rows("select id from shops");
  const reference = "00000000-0000-4000-8000-000000000333";
  await db.exec("set role authenticated");
  const encode = (data) =>
    Buffer.from(JSON.stringify(data)).toString("base64url");
  function session(aal) {
    const exp = Math.floor(Date.now() / 1000) + 3600;
    return {
      access_token: [
        encode({ typ: "JWT", alg: "HS256" }),
        encode({ sub: user.id, aal, exp }),
        encode("fixture"),
      ].join("."),
      expires_in: 3600,
      refresh_token: "fixture-only",
      token_type: "bearer",
      user,
    };
  }
  let access = false,
    reads = 0,
    role = "owner";
  let changedPassword = false;
  page.on("pageerror", (e) => console.error(e.message));
  await page.route("https://fixture.invalid/**", async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const send = (json) => route.fulfill({ json });
    if (path.endsWith("/signup")) {
      assert.equal(request.postDataJSON().email, user.email);
      assert.ok(request.postDataJSON().code_challenge);
      return send(user);
    }
    if (path.endsWith("/token")) {
      const body = request.postDataJSON();
      // Refresh keeps the level reached by the fixture's last verified challenge.
      if (body.refresh_token) {
        assert.equal(body.refresh_token, "fixture-only");
        return send(session(access ? "aal2" : "aal1"));
      }
      if (body.password === "wrong-password")
        return route.fulfill({
          status: 400,
          json: { code: "invalid_credentials", msg: "Incorrect password" },
        });
      if (body.auth_code) {
        assert.ok(["test-recovery", "test-signup"].includes(body.auth_code));
        assert.ok(body.code_verifier);
      }
      await db.exec("set test.aal='aal1'");
      assert.equal((await rows("select * from members")).length, 0);
      return send(session("aal1"));
    }
    if (path.endsWith("/user")) {
      if (request.method() === "PUT") {
        assert.equal(request.postDataJSON().password, "new-fictional-password");
        changedPassword = true;
      }
      return send(user);
    }
    if (path.endsWith("/recover") || path.endsWith("/logout")) return send({});
    if (path.endsWith("/factors"))
      return send({
        ...factor,
        status: "unverified",
        totp: {
          qr_code: '<svg xmlns="http://www.w3.org/2000/svg"/>',
          secret: "fixture",
        },
      });
    if (path.endsWith("/challenge")) return send({ id: "fixture-challenge" });
    if (path.endsWith("/verify")) {
      if (request.postDataJSON().code !== "123456")
        return route.fulfill({ status: 422, json: { msg: "Invalid code" } });
      await db.exec("set test.aal='aal2'");
      access = true;
      user.factors = [factor];
      return send(session("aal2"));
    }
    if (path.endsWith("/is_platform_admin"))
      return send((await rows("select public.is_platform_admin() as allowed"))[0].allowed);
    if (!access) throw Error("Data requested before MFA");
    if (path.endsWith("/claim_owner"))
      return send((await rows("select claim_owner() as ok"))[0].ok);
    const deviceRead = ["device_sla_report", "export_compliance_audit", "get_shop_manual_control_mode"]
      .find((rpc) => path === "/rest/v1/rpc/" + rpc);
    if (deviceRead) {
      const [{ value }] = await rows("select public." + deviceRead + "($1) as value", [request.postDataJSON().p_shop]);
      return send(value);
    }
    if(path.endsWith("/device_control_overview"))
      return send((await rows("select public.device_control_overview($1) as state",[request.postDataJSON().p_shop]))[0].state);
    if(path.endsWith("/void_wrong_sale")){
      const d=request.postDataJSON();
      await rows("select public.void_wrong_sale($1,$2,$3)",[d.p_shop,d.p_loan,d.p_reason]);
      return send(null);
    }
    if (path.endsWith("/staff_list"))
      return send(await rows("select * from staff_list($1)", [shop]));
    if (path.endsWith("/set_staff")) {
      assert.deepEqual(request.postDataJSON(), {
        p_shop: shop,
        p_account: factor.id,
        p_role: "cashier",
      });
      await rows("select set_staff($1,$2,$3)", [shop, factor.id, "cashier"]);
      return send(null);
    }
    if(path.endsWith("/my_branches"))return send((await rows("select public.my_branches() as data"))[0].data);
    if(path.endsWith("/branch_admin")){
      const d=request.postDataJSON();
      return send((await rows("select public.branch_admin($1,$2,$3) as data",[d.p_shop,d.p_action,JSON.stringify(d.p_data)]))[0].data);
    }
    if (path.endsWith("/members"))
      return send(
        await rows(
          "select shop,role,jsonb_build_object('name',name,'branches',branches) shops from members join shops on shop=id",
        ),
      );
    if(path.endsWith("/return_console")){
      const d=request.postDataJSON();
      return send((await rows("select public.return_console($1,$2,$3) as data",[d.p_shop,d.p_action,JSON.stringify(d.p_data)]))[0].data);
    }
    if(path.endsWith("/payment_link_console")){
      return send((await rows("select public.payment_link_console($1) as data",[request.postDataJSON().p_shop]))[0].data);
    }
    if(path.endsWith("/integration_targets")){
      const d=request.postDataJSON();
      return send((await rows("select public.integration_targets($1,$2,$3) as data",[d.p_shop,d.p_firebase,d.p_merchant]))[0].data);
    }
    if (path.endsWith("/push_console")) {
      const d=request.postDataJSON();
      return send((await rows("select public.push_console($1,$2) as info",[d.p_shop,d.p_request]))[0].info);
    }
    if (path.endsWith("/operations_summary")) {
      const d=request.postDataJSON();
      return send((await rows("select public.operations_summary($1,$2) as info",[d.p_shop,d.p_branch]))[0].info);
    }
    if (path.endsWith("/archive_records")) {
      const d=request.postDataJSON();
      await rows("select public.archive_records($1,$2,$3,$4,$5)",[d.p_shop,d.p_kind,d.p_ids,d.p_archive,d.p_reason]);
      return send(null);
    }
    if (path.endsWith("/issue_qr_session")) {
      const args = request.postDataJSON();
      const [{ value }] = await rows("select public.issue_qr_session($1,$2,$3,$4) as value",
        [args.p_shop, args.p_loan, args.p_qr_kind, args.p_ttl_minutes]);
      return send(value);
    }
    if (path.endsWith("/manage_borrower_link")) {
      const d=request.postDataJSON();
      return send((await rows("select public.manage_borrower_link($1,$2,$3) as code",[d.p_shop,d.p_loan,d.p_revoke]))[0].code);
    }
    if (path.endsWith("/cash_shift")) {
      const d=request.postDataJSON();
      const [result]=await rows("select public.cash_shift($1,$2,$3,$4,$5,$6,$7) as data",
        [d.p_shop,d.p_branch,d.p_action,d.p_id??null,d.p_revision??null,d.p_amount??null,d.p_note??""]);
      return send(result.data);
    }
    if (path.endsWith("/retail_snapshot")) {
      assert.equal(request.postDataJSON().p_shop, shop);
      reads++;
      return send(
        (await rows("select retail_snapshot($1) workspace", [shop]))[0]
          .workspace,
      );
    }
    if (path.endsWith("/lookup_device_enrollment")) {
      const { p_shop, p_reference } = request.postDataJSON();
      const [result] = await rows("select lookup_device_enrollment($1,$2) as registration", [
        p_shop, p_reference,
      ]);
      return send(result.registration);
    }
    if (path.endsWith("/lookup_customer_by_phone")) {
      const { p_shop, p_phone } = request.postDataJSON();
      const [result] = await rows("select lookup_customer_by_phone($1,$2) as data", [
        p_shop, p_phone,
      ]);
      return send(result.data);
    }
    const canonicalRpc = [
      "upsert_customer_profile", "upsert_device_master", "complete_retail_sale", "post_sale_payment",
      "corporate_onboarding", "corporate_workspace_notices",
    ]
      .find((rpc) => path === `/rest/v1/rpc/${rpc}`);
    if (canonicalRpc) {
      const args = Object.entries(request.postDataJSON());
      assert.ok(args.every(([name]) => /^p_[a-z][a-z0-9_]*$/.test(name)));
      const parameters = args.map(([name], i) => `${name} => $${i + 1}`).join(", ");
      try {
        const [result] = await rows(
          `select public.${canonicalRpc}(${parameters}) as data`,
          args.map(([, value]) => value),
        );
        return send(result.data);
      } catch (err) {
        if (err.code !== "42501") throw err;
        return route.fulfill({ status: 403, json: { code: err.code, message: err.message } });
      }
    }
    if (path.endsWith("/check_device_identifiers")) {
      const { p_shop, p_serial, p_imei1, p_imei2 } = request.postDataJSON();
      const [result] = await rows(
        "select check_device_identifiers($1,$2,$3,$4) as data",
        [p_shop, p_serial, p_imei1 ?? null, p_imei2 ?? null],
      );
      return send(result.data);
    }
    if (path.endsWith("/complete_new_sale")) {
      const d = request.postDataJSON();
      const [result] = await rows(
        `select complete_new_sale(
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,
          $18,$19,$20,$21,$22,$23,$24::date,$25,$26,$27,$28,$29
        ) as data`,
        [
          d.p_shop, d.p_customer_id, d.p_customer_mode, d.p_customer_name,
          d.p_customer_phone, d.p_customer_email, d.p_customer_address,
          d.p_customer_notes, d.p_device_source, d.p_device_id, d.p_brand,
          d.p_model, d.p_serial, d.p_imei1, d.p_imei2, d.p_branch,
          d.p_imei_override_reason, d.p_price, d.p_deposit, d.p_fee, d.p_bps,
          d.p_months, d.p_method, d.p_first_due, d.p_signer,
          d.p_enrollment_status, d.p_enrollment_note, d.p_issue_token,
          d.p_enrollment_reference ?? null,
        ],
      );
      return send(result.data);
    }
    if (path.endsWith("/update_agreement_enrollment_status")) {
      const d = request.postDataJSON();
      await rows("select update_agreement_enrollment_status($1,$2,$3,$4)", [
        d.p_shop, d.p_loan, d.p_status, d.p_note ?? null,
      ]);
      return send(null);
    }
    if (path.endsWith("/customers")) {
      const data = request.postDataJSON();
      assert.deepEqual(data, { shop, name: "Test User", phone: "9000000000" });
      return send(
        (
          await rows(
            "insert into customers(shop,name,phone) values($1,$2,$3) returning id",
            [data.shop, data.name, data.phone],
          )
        )[0],
      );
    }
    if (path.endsWith("/devices")) {
      const d = request.postDataJSON();
      return send(
        (
          await rows(
            "insert into devices(shop,model,serial,branch) values($1,$2,$3,$4) returning id",
            [d.shop, d.model, d.serial, d.branch],
          )
        )[0],
      );
    }
    if (path.endsWith("/schedule") || path.endsWith("/agreements")) {
      const d = request.postDataJSON();
      const terms = [
        d.price,
        d.deposit,
        d.fee,
        d.bps,
        d.months,
        d.method,
        d.first_due,
      ];
      if (path.endsWith("/schedule"))
        return send(
          await rows(
            "select seq,due::text,amount from schedule($1,$2,$3,$4,$5,$6,$7)",
            terms,
          ),
        );
      return send(
        (
          await rows(
            "insert into agreements(shop,customer,device,price,deposit,fee,bps,months,method,first_due,signer) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id",
            [d.shop, d.customer, d.device, ...terms, d.signer],
          )
        )[0],
      );
    }
    if (path.endsWith("/data_management_summary")) {
      const { p_shop } = request.postDataJSON();
      const [result] = await rows("select public.data_management_summary($1) as data", [p_shop]);
      return send(result.data);
    }
    if (path.endsWith("/security_incident_index")) {
      const args = request.postDataJSON();
      const [result] = await rows("select security_incident_index($1,$2,$3,$4) as data", [
        args.p_shop, args.p_kind, args.p_sale, args.p_offset,
      ]);
      return send(result.data);
    }
    if (path.endsWith("/sale_security_incidents")) {
      const args = request.postDataJSON();
      const [result] = await rows("select sale_security_incidents($1,$2,$3,$4) as data", [
        args.p_shop, args.p_loan, args.p_kind, args.p_reason,
      ]);
      return send(result.data);
    }
    if (path.endsWith("/post_cash")) {
      const payment = request.postDataJSON();
      const [result] = await rows("select post_cash($1,$2,$3,$4) as id", [
        payment.p_shop,
        payment.p_loan,
        payment.p_amount,
        payment.p_ref,
      ]);
      return send(result.id);
    }
    if (path === "/rest/v1/device_commands" && request.method() === "GET") {
      const filters = new URL(request.url()).searchParams;
      return send(await rows(
        "select id,command_type,status,queued_at,delivered_at,acked_at,failed_reason from public.device_commands where shop=$1 and loan=$2 order by seq desc limit 30",
        [filters.get("shop").slice(3), filters.get("loan").slice(3)],
      ));
    }
    if (path === "/rest/v1/shops") {
      const id = new URL(request.url()).searchParams.get("id").slice(3);
      return send(
        (
          await rows(
            "select gro_name,gro_email,gro_phone,upi_vpa,late_fee_bps,apk_download_url,apk_sha256,api_base_url,shop_address,shop_phone,shop_maps_url from shops where id=$1",
            [id],
          )
        )[0],
      );
    }
    if (path.endsWith("/claim_guarantor_access")) {
      await rows("select claim_guarantor_access()");
      return send(null);
    }
    if (path.endsWith("/guarantor_dashboard")) {
      const [result] = await rows("select guarantor_dashboard() as data");
      return send(result.data);
    }
    if (path.endsWith("/entries")) {
      const e = request.postDataJSON();
      return send(
        (
          await rows(
            "insert into entries(shop,loan,ref,amount,undo,reason) values($1,$2,$3,$4,$5,$6) returning id",
            [e.shop, e.loan, e.ref, e.amount, e.undo ?? null, e.reason ?? null],
          )
        )[0],
      );
    }
    throw Error(path);
  });
  await page.goto(server.resolvedUrls.local[0]);
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await page.getByText("Staff sign in").waitFor();
  if (process.env.SAVE_SCREENSHOTS) await page.screenshot({ path: "docs/staff-login.png" });
  await page.getByRole("tab", { name: "Sign up", exact: true }).click();
  await page.getByRole("heading", { name: "Create staff account", exact: true }).waitFor();
  await page.getByLabel("Work email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("fictional-password");
  await page.getByLabel("Confirm password").fill("fictional-password");
  await click("Send verification email");
  await page.getByRole("status").waitFor();
  await page.goto(server.resolvedUrls.local[0] + "?code=test-signup");
  await click("Generate QR code");
  await page.getByLabel("Authenticator code").fill("123456");
  await click("Verify code");
  await page.locator(".dashboard-page").waitFor();
  assert.equal((await rows("select role from members"))[0].role, "owner");
  const [enrollment] = await rows(
    "select enroll_device($1,'Main',$2,'QR Test Customer','9000000099','QR-TEST-2026','QR Test Device','{}'::jsonb,true) as registration",
    [shop, reference],
  );
  assert.equal(enrollment.registration.reference, reference);
  assert.equal(
    (await rows("select lookup_device_enrollment($1,$2) as registration", [shop, reference]))[0].registration.device,
    enrollment.registration.device,
  );
  await db.exec("set test.aal='aal1'");
  await assert.rejects(rows("select lookup_device_enrollment($1,$2)", [shop, reference]), { code: "42501" });
  await assert.rejects(rows("select security_incident_index($1,null,null,0)", [shop]), { code: "42501" });
  await db.exec("set test.aal='aal2'");
  await assert.rejects(rows("select lookup_device_enrollment($1,$2)", [user.id, reference]), { code: "42501" });
  await assert.rejects(rows("select security_incident_index($1,null,null,0)", [user.id]), { code: "42501" });
  await click("Inventory");
  await click("Open Android registration");
  await page.getByLabel("Registration reference").fill("EMIGUARD:REG:1:" + reference);
  await click("Open registration");
  await page.getByRole("dialog").getByText("QR Test Customer · QR Test Device").waitFor();
  assert.equal(await page.getByRole("dialog").locator("select[name=device]").count(), 0);
  await page.getByRole("button", { name: "Next: Review & Save" }).click();
  await page.getByRole("dialog").getByText("QR Test Customer").first().waitFor();
  await page.getByRole("dialog").getByText("QR Test Device").first().waitFor();
  await click("Close");
  await click("Sign out");
  await page.getByText("Staff sign in").waitFor();
  access = false;
  reads = 0;
  await page.getByLabel("Work email").fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("wrong-password");
  await click("Sign in");
  await page.getByRole("alert").waitFor();
  assert.equal(reads, 0);
  await click("Forgot password?");
  await page.getByLabel("Work email").fill(user.email);
  await click("Send reset link");
  await page.getByRole("status").waitFor();
  await page.goto(
    server.resolvedUrls.local[0] + "?recovery=1&code=test-recovery",
  );
  await page.getByLabel("Authenticator code").fill("123456");
  await click("Verify code");
  await page.getByRole("heading", { name: "Set new password" }).waitFor();
  await page.reload();
  await page.getByRole("heading", { name: "Set new password" }).waitFor();
  await page
    .getByLabel("Password", { exact: true })
    .fill("new-fictional-password");
  await page.getByLabel("Confirm password").fill("new-fictional-password");
  await click("Save new password");
  await page.getByText("Staff sign in").waitFor();
  assert.ok(changedPassword);
  assert.equal(reads, 0);
  for (role of ["owner", "clerk", "revoked"]) {
    if (role === "revoked")
      await db.exec(
        `reset role; delete from members where actor='${user.id}';set role authenticated`,
      );
    if (role === "clerk")
      await db.exec(
        `reset role; update members set role='clerk' where actor='${user.id}';set role authenticated`,
      );
    access = false;
    await page.getByLabel("Work email").fill(user.email);
    await page
      .getByLabel("Password", { exact: true })
      .fill("fictional-password");
    await click("Sign in");
    await page.getByLabel("Authenticator code").fill("000000");
    await click("Verify code");
    await page.getByRole("alert").waitFor();
    assert.equal(access, false);
    await page.getByLabel("Authenticator code").fill("123456");
    assert.equal(access, false);
    await click("Verify code");
    if (role === "revoked") {
      await page.getByText("Workspace access required").waitFor();
      assert.equal(await page.locator(".shop").count(), 0);
      await click("Sign out");
      await page.reload();
      await page.getByText("Staff sign in").waitFor();
      continue;
    }
    await page
      .locator(".shop")
      .filter({ hasText: "Fixture shop" })
      .waitFor()
      .catch(async (err) => {
        console.log(await page.locator("body").innerText(), reads);
        throw err;
      });
    if (role === "owner") {
      await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("button", { name: "Overview", exact: true }).click();
      await page.getByRole("tab", { name: "Overview", exact: true }).click();
      await page.getByRole("region", { name: "Device and till activity metrics" }).waitFor();
      await click("Sales");
      await checkOwnerSales(page);
      await click("Returns & replacements");
      await page.getByText("No matching records").waitFor();
      await page.getByText("More tools", {exact:true}).click();
      await click("Payments & UPI");
      await page.getByRole("heading",{name:"Owner UPI QR"}).waitFor();
      await page.getByText("No valid owner UPI ID is configured.").waitFor();
      await click("Push diagnostics");
      await page.getByText(/No active push tokens/).waitFor();
      await click("Cash management");
      await click("Load shifts");
      await page.getByText("No shifts for this branch.").waitFor();
      await page.getByLabel("Amount (₹)", {exact:true}).fill("123.45");
      await click("Save operation");
      await page.locator(".cash-summary-line").filter({ hasText: "Expected" }).getByText("₹123.45", { exact: true }).waitFor();
      await page.getByLabel("Amount (₹)", {exact:true}).fill("123.45");
      await click("Save operation");
      await page.locator(".shift-statement").getByText("submitted", { exact: true }).waitFor();
      await click("Device Users");
      await click("Add Device User");
      await page.getByLabel("Full name").fill("Test User");
      await page.getByLabel("Mobile number").fill("9000000000");
      await page.getByRole("checkbox", { name: "Device User consented to contact" }).check();
      await click("Save Device User");
      await page.getByText("Test User",{exact:true}).waitFor();
      assert.equal(reads, 2);
      for(const action of ["Archive","Restore"]){
        await click("Archive or restore");
        const modal=page.getByRole("dialog");
        await modal.getByLabel("Action").selectOption(String(action==="Restore"));
        await modal.getByRole("checkbox",{name:/Test User/}).check();
        await modal.getByLabel("Reason").fill("Correct customer record");
        await click(action+" selected (1)");
        await page.getByText(action+" completed for 1 record(s).").waitFor();
      }
      await click("Inventory");
      await click("Add device");
      const form = page.getByRole("dialog");
      await form.getByLabel("Model").fill("Test handset");
      await form.getByLabel("Serial number").fill("STAGING-12345");
      await click("Add to inventory");
      await page.getByText("Test handset", { exact: true }).waitFor();
      await click("Sales");
      await click("New sale");
      // Returning customer auto-lookup by mobile number (+91 normalized)
      await form.locator("[name=lookupPhone]").fill("+91 90000 00000");
      await form.getByText("Returning Customer Found").waitFor();
      await form.getByRole("button", { name: "Next: Device" }).click();
      await form.locator("select[name=device]").selectOption(
        await form.locator("select[name=device] option").filter({ hasText: "Test handset" }).getAttribute("value"),
      );
      await form.getByRole("button", { name: "Next: Enrollment QR" }).click();
      await form.getByText("Optional: internal pre-save reference code").click();
      await form.locator("svg.qr-svg").waitFor();
      await form.getByRole("button", { name: "Next: Review & Save" }).click();
      await form.getByText(/₹20,900/).waitFor();
      await form.locator("[name=signer]").fill("Test User");
      for (const box of await form.getByRole("checkbox").all())
        await box.check();
      await click("Activate agreement");
      await form.locator(".agreement-balance").filter({hasText:"₹15,900"}).waitFor();
      // EMIA-034: Agreement MUST stay Pending Scan until a real post-save QR session is issued.
      const [{ enrollment_status }] = await rows("select enrollment_status from agreements where shop=$1", [shop]);
      assert.equal(enrollment_status, "pending_scan");
      await form.getByRole("tablist", { name: "Agreement sections" }).getByRole("tab", { name: "Enrollment QR", exact: true }).click();
      await form.locator("#sale-enrollment").getByText("Not enrolled", {exact:true}).waitFor();
      await form.getByRole("tab", {name:"Actions",exact:true}).click();
      await form.getByRole("button", {name:/Return or replace/}).click();
      await page.getByRole("dialog").getByText("Return intake", {exact:true}).waitFor();
      await click("Close");
      await click("Sales");
      await click("Test User");
      await form.getByRole("tab", {name:"Activity",exact:true}).click();
      await form.getByText("Security incidents", {exact:true}).click();
      await form.getByLabel("Customer report summary").fill("Customer reports the test device missing");
      await click("File report");
      await form.getByText(/Reported lost/).waitFor();
      await form.getByLabel("Recovery details").fill("Customer reports finding the test device");
      await click("Record recovery");
      await form.getByText("recovered", {exact:true}).waitFor();
      await click("Close");
      await click("Security incidents");
      await page.getByRole("cell", {name:"Recovery recorded",exact:true}).waitFor();
      await click("Open sale");
      await form.getByRole("tablist", { name: "Agreement sections" }).getByRole("tab", { name: "Enrollment QR", exact: true }).click();
      const pairingTabs = form.getByRole("tablist", { name: "QR pairing modes" });
      await pairingTabs.getByRole("tab", { name: "Customer app" }).click();
      await click("Create customer QR");
      assert.match(await form.getByLabel("Customer agreement code").inputValue(), /^[a-f0-9]{64}$/);
      await pairingTabs.getByRole("tab", { name: "Statement link" }).click();
      await click("Create 24h link");
      const link = await form.locator("input[aria-label='Read-only borrower link']").inputValue();
      assert.match(link, /#loan=[a-f0-9-]+&token=view_[a-f0-9]{64}$/);
      await click("Revoke link");
      await form.getByText("Statement link revoked.", {exact:true}).waitFor();
      const [agreement] = await rows(
        "select payload from financial_documents where kind='agreement'",
      );
      assert.equal(agreement.payload.agreement.signer, "Test User");
      assert.equal(agreement.payload.schedule.length, 6);
      assert.equal(
        agreement.payload.schedule.reduce((sum, item) => sum + item.paise, 0),
        1590000,
      );
      const [{ id: customer }] = await rows("select id from customers where name='Test User'");
      const key = shop + "/" + customer + "/" + crypto.randomUUID() + ".pdf";
      assert.equal(
        (await rows("select can_access_kyc($1) as allowed", [key]))[0].allowed,
        true,
      );
      assert.equal(
        (
          await rows("select can_access_kyc($1) as allowed", [
            key.replace(shop, crypto.randomUUID()),
          ])
        )[0].allowed,
        false,
      );
      await assert.rejects(rows("delete from financial_documents"), {
        code: "42501",
      });
      await click("Close");
      await click("Sales");
      await click("Collect");
      await form.locator("[name=amount]").fill("100");
      await form.locator("[name=ref]").fill("STAGING-CASH");
      await form.getByRole("checkbox").check();
      await click("Post payment");
      await form.getByText(/STAGING-CASH/).waitFor();
      const [receipt] = await rows(
        "select payload from financial_documents where kind='receipt'",
      );
      assert.equal(receipt.payload.entry.ref, "STAGING-CASH");
      assert.equal(receipt.payload.entry.amount, 10000);
      await click("Close");
      await click("Test User");
      await form.locator(".agreement-balance").filter({hasText:"₹15,800"}).waitFor();
      await click("Close");
      const [{sale:trial}]=await rows("select public.complete_new_sale($1,$2,'existing','Test User','9000000000',null,null,null,'ad_hoc_sale',null,'Lab','Reuse handset','TRIAL-8899',null,null,'Main',null,2000000,500000,0,1200,6,'Flat',current_date+30,'Test User','pending_scan',null,true,'LAB-TRIAL-001') as sale",[shop,customer]);
      await page.reload();
      await page.locator(".dashboard-page").waitFor();
      await click("Settings");
      const settingsMenu = page.getByRole("navigation", { name: "Settings menu" });
      await settingsMenu.getByRole("button", { name: "Team", exact: true }).click();
      await page.getByRole("tab", { name: "Staff" }).click();
      await settingsMenu.getByRole("button", { name: "Reuse test device", exact: true }).click();
      const panel=page.locator(".test-device");
      await panel.getByLabel("Find a sold device").fill("Test handset");
      await panel.getByLabel("Test sale",{exact:true}).selectOption({index:1});
      await panel.getByText(/recorded payments/).waitFor();
      await panel.getByLabel("Find a sold device").fill("8899");
      await panel.getByLabel("Test sale",{exact:true}).selectOption(trial.agreement_id);
      await panel.getByLabel("Archive reason").fill("Repeat enrollment on the test phone");
      await panel.getByRole("checkbox").check();
      await panel.getByRole("button",{name:/Archive test sale/}).click();
      await panel.getByText(/test sale archived/).waitFor();
      assert.equal((await rows("select sold from devices where id=$1",[trial.device_id]))[0].sold,false);
      await click("View inventory");
      await page.getByRole("group", { name: "Filter by status" }).getByRole("button", { name: "Available", exact: true }).click();
      await page.getByText("Reuse handset", { exact: true }).waitFor();
      await click("Settings");
      await settingsMenu.getByRole("button", { name: "Integrations", exact: true }).click();
      await page.getByLabel("Firebase project ID").fill("shivam-test");
      assert.equal(await page.getByLabel("Merchant account ID").count(),0);
      await click("Save identifiers");
      await page.getByText("Provider identifiers saved").waitFor();
      assert.equal((await rows("select public.integration_targets($1) as targets",[shop]))[0].targets.firebase,"shivam-test");
      await settingsMenu.getByRole("button", { name: "Team", exact: true }).click();
      await page.getByRole("tab", { name: "Staff" }).click();
      await page.getByLabel("Verified staff account ID").fill(factor.id);
      await page.getByLabel(/I verified the account/).check();
      await click("Update access");
      await page.getByText(/cashier@example.invalid/).waitFor();
    } else {
      await page.getByRole("button", { name: "Add device" }).waitFor();
      assert.equal(
        await page.getByRole("button", { name: "Device Users" }).count(),
        0,
      );
    }
    await click("Sign out");
    await page.getByText("Staff sign in").waitFor();
  }
  await db.exec(`
    reset role;
    create or replace function auth.jwt() returns jsonb language sql stable as $$
      select nullif(current_setting('request.jwt.claims', true), '')::jsonb
    $$;
    create or replace function auth.uid() returns uuid language sql stable as $$
      select (auth.jwt()->>'sub')::uuid
    $$;
  `);
  await db.exec(readFileSync("tests/staging.sql", "utf8"));
  console.log(
    "Browser, fresh migrations and PostgreSQL passed with simulated Auth and HTTP transport",
  );
} finally {
  await db.close();
  await browser.close();
  await server.close();
}
