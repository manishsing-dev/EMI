import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

const ref = "xyynsnfibnyesekavpdt";
const endpoint = `https://${ref}.supabase.co`;
const windows = process.platform === "win32";
const cli = resolve(windows ? "node_modules/.bin/supabase.cmd" : "node_modules/.bin/supabase");
const options = { auth: { persistSession: false, autoRefreshToken: false } };

function command(args) {
  try {
    const executable = windows ? "powershell.exe" : cli;
    const parameters = windows
      ? ["-NoProfile", "-Command", "& " + [cli, ...args].map(arg => "'" + arg.replaceAll("'", "''") + "'").join(" ")]
      : args;
    return execFileSync(executable, parameters, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, SUPABASE_TELEMETRY_DISABLED: "1" },
    });
  } catch (error) {
    const diagnostic = `${error.stderr ?? ""}\n${error.stdout ?? ""}`;
    const codes = [...new Set(diagnostic.match(/(?:SQLSTATE\s+|"(?:code|sqlstate)"\s*:\s*")[0-9A-Z]{5}/gi) ?? [])];
    throw new Error(`Staging CLI command failed: ${args.slice(0, 2).join(" ")} (exit ${error.status}) ${codes.join(", ")}`);
  }
}

function sql(statement) {
  const file = process.env.SAFETY_GUARD_HTTP_SQL_FILE;
  assert.ok(file, "Set SAFETY_GUARD_HTTP_SQL_FILE to a writable temporary SQL file path");
  writeFileSync(file, statement);
  command(["db", "query", `--remote=${ref}`, "--file", file, "--yes"]);
}

function requireData(result, label) {
  if (result.error) throw new Error(`${label}: ${result.error.code ?? result.error.statusCode ?? result.error.status ?? "error"}`);
  return result.data;
}

// RFC 6238 test client for the provider-generated TOTP enrollment secret.
function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/=+$/, "")].map(c => {
    const value = alphabet.indexOf(c);
    assert.ok(value >= 0, "Unexpected TOTP secret encoding");
    return value.toString(2).padStart(5, "0");
  }).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map(bits => parseInt(bits, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", key).update(counter).digest();
  return String((digest.readUInt32BE(digest.at(-1) & 15) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function checkBrowserSwitch(owner, foreign, publicKey) {
  const { createServer } = await import("vite");
  const { chromium } = await import("playwright");
  process.env.VITE_EMIGUARD_PROFILE = "corporate_mdm";
  process.env.VITE_SUPABASE_URL = endpoint;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = publicKey;
  const { session } = requireData(await owner.client.auth.getSession(), "Browser fixture session");
  const server = await createServer({
    server: { host: "127.0.0.1", port: 5298, strictPort: true, hmr: false, watch: null },
  });
  let browser;
  try {
    await server.listen();
    browser = await chromium.launch({ channel: process.env.SAFETY_GUARD_BROWSER_CHANNEL ?? "chrome" });
    const page = await browser.newPage();
    const authKey = `safety-guard-admin:${new URL(endpoint).host}`;
    await page.addInitScript(({ authKey, session }) => {
      if (sessionStorage.getItem("fixture-initialized")) return;
      localStorage.setItem(authKey, JSON.stringify(session));
      sessionStorage.setItem("fixture-initialized", "true");
    }, { authKey, session });
    await page.goto(`${server.resolvedUrls.local[0]}?company=workspace`);
    const company = page.getByLabel("Company", { exact: true });
    try {
      await company.waitFor({ timeout: 12000 });
    } catch {
      const status = await page.getByRole("status").allTextContents();
      const alerts = await page.getByRole("alert").allTextContents();
      const signedOut = await page.getByRole("button", { name: "Sign in", exact: true }).count();
      throw new Error(`Company switcher unavailable. Signed-out view: ${Boolean(signedOut)}. ${[...status, ...alerts].join(" ")}`);
    }
    await company.selectOption(owner.company);
    await page.getByText("CONCURRENT-1", { exact: true }).waitFor();
    await company.selectOption(foreign.company);
    await page.getByText("CONCURRENT-1", { exact: true }).waitFor({ state: "hidden" });
    await page.getByText("Loading workspace…", { exact: true }).waitFor({ state: "hidden" });
    assert.equal(await page.getByRole("button", { name: "Add asset" }).count(), 0);
    await company.selectOption(owner.company);
    await page.getByText("CONCURRENT-1", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Sign out" }).click();
    await page.getByRole("button", { name: "Sign in" }).waitFor();
    assert.equal(await page.getByText("CONCURRENT-1", { exact: true }).count(), 0);
    console.log("Staging browser cache checks passed across tenant switch and sign-out.");
  } finally {
    await browser?.close();
    await server.close();
  }
}

async function checkBrowserJourney(applicant, reviewer, publicKey, companyCreated) {
  const { createServer } = await import("vite");
  const { chromium } = await import("playwright");
  process.env.VITE_EMIGUARD_PROFILE = "corporate_mdm";
  process.env.VITE_SUPABASE_URL = endpoint;
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = publicKey;
  const name = "Staging browser " + applicant.user.slice(0, 8);
  const server = await createServer({
    server: { host: "127.0.0.1", port: 5299, strictPort: true, watch: null, hmr: false },
  });
  let browser;
  async function open(fixture, route) {
    const page = await browser.newPage();
    const { session } = requireData(await fixture.client.auth.getSession(), "Recover browser fixture session");
    await page.addInitScript(({ key, session }) => {
      if (sessionStorage.getItem("fixture-initialized")) return;
      localStorage.setItem(key, JSON.stringify(session));
      sessionStorage.setItem("fixture-initialized", "true");
    }, { key: "safety-guard-admin:" + new URL(endpoint).host, session });
    await page.goto(server.resolvedUrls.local[0] + "?company=" + route, { waitUntil: "domcontentloaded", timeout: 60000 });
    return page;
  }

  try {
    await server.listen();
    browser = await chromium.launch({ channel: process.env.SAFETY_GUARD_BROWSER_CHANNEL ?? "chrome" });
    const apply = await open(applicant, "apply");
    for (const [label, value] of [
      ["Legal name", name + " Limited"], ["Display name", name], ["Requested seats", "1"],
      ["Industry", "Field services"], ["Business type", "Limited company"], ["Business email", "company@example.invalid"],
      ["Business phone", "+1 202 555 0130"], ["Registered business address", "123 Fictional Avenue"],
      ["Authorized representative", "Test Representative"], ["Intended business use", "Company device management for field services."],
      ["Estimated employees", "5"], ["Number of branches", "1"],
    ]) await apply.getByLabel(label, { exact: true }).fill(value);
    const agreements = apply.getByRole("checkbox", {name:/I accept the/});
    await agreements.nth(6).waitFor();
    assert.equal(await agreements.count(),7);
    for (const agreement of await agreements.all()) await agreement.check();
    await apply.getByRole("button", { name: "Submit application", exact: true }).click();
    await apply.getByText(/Application submitted. Reference/).waitFor();

    const review = await open(reviewer, "review");
    const card = review.locator("article").filter({ has: review.getByRole("heading", { name, exact: true }) });
    await card.getByText("Agreement receipt", {exact:true}).click();
    await card.getByText(/Platform terms of service .*v1/).waitFor();
    await card.getByRole("button", { name: "View verification details" }).click();
    await card.getByText("Test Representative", { exact: true }).waitFor();
    await card.getByLabel("Reason", { exact: true }).fill("Start fictional staging review");
    await card.getByRole("button", { name: "Save decision" }).click();
    await card.getByLabel("Decision").selectOption("approved");
    await card.getByLabel("Reason", { exact: true }).fill("Approve fictional staging application");
    await card.getByRole("button", { name: "Save decision" }).click();
    await card.getByRole("button", { name: "Allocate seats" }).waitFor();
    const workspaces = requireData(await applicant.client.rpc("corporate_list_workspaces"), "Find approved browser workspace");
    const workspace = workspaces.find(row => row.company_name === name);
    assert.ok(workspace, "Approved browser workspace missing");
    companyCreated(workspace.company_id);
    await card.getByLabel("Seats", { exact: true }).fill("1");
    await card.getByLabel("License term").selectOption("annual");
    await card.getByLabel("Reason", { exact: true }).fill("Allocate one staging seat");
    await card.getByRole("button", { name: "Allocate seats" }).click();
    await review.getByText("Licenses allocated.", { exact: true }).waitFor();

    await card.getByText("Renew or adjust licenses", { exact: true }).click();
    await card.getByRole("combobox", {name:/Extension/}).selectOption("12");
    await card.getByLabel("Change justification").fill("Fictional staging renewal");
    await card.getByRole("button", {name:"Apply license change"}).click();
    await card.getByText("Allocation updated.", {exact:true}).waitFor();
    const portal = await open(applicant, "workspace");
    await portal.getByLabel("Company", { exact: true }).selectOption(workspace.company_id);
    await portal.getByRole("button",{name:"Collapse navigation"}).click();
    await portal.getByRole("button",{name:"Expand navigation"}).click();
    await portal.getByLabel("IT support phone", { exact: true }).fill("+1 202 555 0130");
    await portal.getByLabel("Asset return instructions", { exact: true }).fill("Contact staging IT.");
    await portal.getByRole("button", { name: "Save support details" }).click();
    await portal.getByText("Support details saved.", { exact: true }).waitFor();
    const organization = portal.locator("#company-organization");
    await organization.getByLabel("Name", { exact: true }).fill("Headquarters");
    await organization.getByRole("button", { name: "Add unit" }).click();
    await organization.getByText("Organization unit added.", { exact: true }).waitFor();
    await organization.getByLabel("Full name", { exact: true }).fill("Staging Employee");
    await organization.getByLabel("Employee ID", { exact: true }).fill("WEB-EMP-1");
    await organization.getByLabel("Work email", {exact:true}).fill("employee@example.invalid");
    await organization.getByLabel("Job title", {exact:true}).fill("Coordinator");
    await organization.getByRole("button", { name: "Add employee" }).click();
    await organization.getByText("Employee added.", { exact: true }).waitFor();
    await organization.getByText("Import employees", { exact: true }).click();
    await organization.getByLabel(/Employee IDs and names/).fill("X01\tJill Green\nX02\tJames Blue");
    await organization.getByRole("button", { name: "Import batch" }).click();
    await organization.getByText("Imported 2 employees.", { exact: true }).waitFor();
    const directoryDownload = portal.waitForEvent("download");
    await organization.getByRole("button", { name: "Export current employee page" }).click();
    assert.equal((await directoryDownload).suggestedFilename(), "safety-guard-employee-page.csv");
    await organization.getByText("Offboard multiple employees", {exact:true}).click();
    await organization.getByLabel(/X01 .*Jill Green/).check();
    await organization.getByLabel(/X02 .*James Blue/).check();
    await organization.getByLabel(/End all selected assignments/).check();
    await organization.getByRole("button", {name:"Offboard selected employees"}).click();
    await organization.getByText("Employees offboarded and assignments returned.", {exact:true}).waitFor();
    await organization.getByLabel("Title", { exact: true }).fill("Staging notice");
    await organization.getByLabel("Notice", { exact: true }).fill("This device is owned by the fictional staging company.");
    await organization.getByRole("button", { name: "Publish disclosure" }).click();
    await organization.getByText("Disclosure published.", { exact: true }).waitFor();
    const inventory = portal.locator("#company-assets");
    await inventory.getByLabel("Asset tag", { exact: true }).fill("WEB-ASSET-1");
    await inventory.getByLabel("Device name").fill("Staging phone");
    await inventory.getByRole("button", { name: "Add asset" }).click();
    await inventory.getByText("WEB-ASSET-1", { exact: true }).waitFor();
    await inventory.getByLabel("Asset tag starts with").fill("missing");
    await inventory.getByRole("button", { name: "Search inventory" }).click();
    await inventory.getByText("No assets on this page.").waitFor();
    await inventory.getByLabel("Asset tag starts with").fill("WEB-ASSET");
    await inventory.getByRole("button", { name: "Search inventory" }).click();
    await inventory.getByText("WEB-ASSET-1", { exact: true }).waitFor();
    await portal.getByRole("button", { name: "Complete setup" }).click();
    await portal.getByText("Company setup completed.", { exact: true }).waitFor();
    await inventory.getByLabel("Assignee name or ID starts with").fill("WEB-EMP");
    await inventory.getByRole("button", { name: "Filter assignment choices" }).click();
    await inventory.getByLabel("Employee for WEB-ASSET-1").locator("option", {hasText: "Jill Green"}).waitFor({state:"detached"});
    await inventory.getByLabel("Employee for WEB-ASSET-1").selectOption({ label: "Staging Employee · WEB-EMP-1" });
    await inventory.getByRole("button", { name: "Save assignment" }).click();
    await inventory.getByText("Asset assignment updated.", { exact: true }).waitFor();
    await inventory.getByLabel("Employee for WEB-ASSET-1").selectOption("return");
    await inventory.getByRole("button", {name:"Save assignment"}).click();
    await inventory.getByText(/inventory .*Unassigned/).waitFor();
    await inventory.getByLabel("Employee for WEB-ASSET-1").selectOption({ label: "Staging Employee · WEB-EMP-1" });
    await inventory.getByRole("button",{name:"Save assignment"}).click();
    await inventory.getByText(/inventory .*WEB-EMP-1/).waitFor();
    await inventory.getByRole("button", { name: "Reserve enrollment seat" }).click();
    await inventory.getByText("Seat reserved. Provider enrollment is still required.", { exact: true }).waitFor();
    await inventory.getByText(/Enrolled 0 .*Reserved 1 .*Available 0/).waitFor();
    await inventory.getByText(/Annual 1 .*Custom 0/).waitFor();
    await inventory.getByText("Recent assignments", {exact:true}).click();
    await inventory.getByText(/WEB-EMP-1 .*Current/).waitFor();
    await portal.getByText("Compliance report", {exact:true}).click();
    const complianceDownload = portal.waitForEvent("download");
    await portal.getByRole("button", {name:"Export compliance page"}).click();
    assert.equal((await complianceDownload).suggestedFilename(),"safety-guard-compliance.csv");
    await portal.getByText("Scheduled fleet reports",{exact:true}).click();
    await portal.getByRole("combobox",{name:/Report interval/}).selectOption("daily");
    await portal.getByRole("button",{name:"Save report schedule"}).click();
    await portal.getByRole("button",{name:"Export fleet history page"}).waitFor();
    await portal.getByText("Request additional seats",{exact:true}).click();
    await portal.getByLabel("Additional seats").fill("2");
    await portal.getByLabel("Request reason").fill("Two more staging phones");
    await portal.getByRole("button",{name:"Submit seat request"}).click();
    await portal.getByText("Seat request sent.",{exact:true}).waitFor();
    await review.getByText("Pending seat requests",{exact:true}).click();
    await review.getByLabel("Reviewer response").fill("Approved additional staging seats");
    await review.getByRole("button",{name:"Save seat decision"}).click();
    await review.getByText("Seat request reviewed.",{exact:true}).waitFor();
    const exported = portal.waitForEvent("download");
    await portal.getByRole("button", { name: /Export inventory CSV/ }).click();
    assert.equal((await exported).suggestedFilename(), "safety-guard-device-inventory.csv");
    for (const width of [360, 390, 430, 768, 1024, 1280, 1440, 1920]) {
      await portal.setViewportSize({ width, height: 900 });
      assert.equal(await portal.evaluate(() => document.documentElement.scrollWidth), width,
        "Authenticated workspace overflows at " + width + "px");
    }
    const subject = "Asset support " + applicant.user.slice(0, 8);
    await portal.getByLabel("Subject", { exact: true }).fill(subject);
    await portal.getByLabel("Support request", { exact: true }).fill("Check my fictional asset counts.");
    await portal.getByRole("button", { name: "Open support case" }).click();
    await portal.getByRole("button", { name: subject }).waitFor();
    await review.reload({waitUntil: "domcontentloaded"});
    for (const page of [review, portal]) {
      await page.getByRole("button", { name: subject }).click();
      await page.getByText("Time-limited fleet diagnostics", { exact: true }).click();
    }
    await review.getByRole("button", { name: "Request diagnostics" }).click();
    await review.getByText(/Requested 15 minutes of access/).waitFor();
    await portal.getByRole("button", { name: /Approve pending request/ }).click();
    await portal.getByText(/Approved aggregate diagnostics/).waitFor();
    const diagnosticResponse = review.waitForResponse(response => response.url().endsWith("/rpc/corporate_case_diagnostics"));
    await review.getByRole("button", { name: "View approved counts" }).click();
    const diagnostics = await (await diagnosticResponse).json();
    assert.deepEqual([diagnostics.assets, diagnostics.assigned, diagnostics.expired, diagnostics.code], [1, 1, 0, undefined]);
    await review.getByText(/Assets 1 .*Assigned 1 .*Expired device credentials 0/).waitFor();
    await portal.getByRole("button", { name: "Deny or revoke access" }).click();
    await portal.getByText("Closed diagnostic access.").waitFor();
    await review.getByRole("button", { name: "View approved counts" }).click();
    await review.getByText(/Action unavailable. Check for an open case/).waitFor();
    console.log("Support diagnostic request, approval, aggregate counts and revocation verified.");
    console.log("Staging browser journey passed: application, review, approval, seat allocation, company setup, assignment, reservation and CSV export. Workspace rendered at eight viewport widths.");
  } finally {
    await browser?.close();
    await server.close();
  }
}

const rawKeys = command(["projects", "api-keys", `--remote=${ref}`, "--output-format", "json"]);
const publicKey = rawKeys.match(/sb_publishable_[\w-]+/)?.[0];
assert.ok(publicKey, "Expected staging publishable key");
const bucket = "corporate-private-media";
const fixtures = [
  { company: randomUUID(), role: "company_owner" },
  { company: randomUUID(), role: "viewer" },
].map(fixture => ({ ...fixture, asset: randomUUID(), identity: randomUUID(), credential: randomBytes(32).toString("hex") }));
const fixturePolicy = `sg_probe_${randomUUID().replaceAll("-", "")}`;
const reservationAssets = [randomUUID(), randomUUID()];
let mediaWriteEnabled = false;
let logoUploaded = false;
const logoPath = fixtures[0].company + "/branding/logo.png";
const browserCompanies = [];

try {
  for (const fixture of fixtures) {
    const email = `phase1-${randomUUID()}@example.invalid`;
    const password = randomBytes(32).toString("base64url");
    fixture.user = randomUUID();
    sql(`insert into auth.users(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
      confirmation_token, email_change, email_change_token_new, recovery_token, created_at, updated_at)
      values ('${fixture.user}', '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
        '${email}', extensions.crypt('${password}', extensions.gen_salt('bf')), now(), '', '', '', '', now(), now());`);
    fixture.client = createClient(endpoint, publicKey, options);
    requireData(await fixture.client.auth.signInWithPassword({ email, password }), "Password sign-in");
    fixture.path = `${fixture.company}/probe.txt`;
  }

  sql(`begin;
    ${fixtures.map(({ company, user, role, asset, identity, credential }, index) => `
      insert into public.shops(id,name,management_mode) values ('${company}','Fictional HTTP tenant','corporate_mdm');
      insert into corporate_private.companies values ('${company}','active');
      insert into corporate_private.memberships(company_id,actor_id,role) values ('${company}','${user}','${role}');
      insert into public.corporate_branches(company_id,name) values ('${company}','Main');
      insert into public.corporate_assets(company_id,id,asset_tag,display_name)
      values ('${company}','${asset}','HTTP-${index}','Fictional device');
      insert into corporate_private.device_identities(company_id,asset_id,id,credential_digest,provider_device_reference,expires_at)
      values ('${company}','${asset}','${identity}',extensions.digest('${credential}','sha256'),'fictional-provider-reference',now()+interval '1 hour');
    `).join("\n")}
    insert into corporate_private.license_allocations(company_id,allocated_by,seats,expires_at,reason)
    values ('${fixtures[0].company}','${fixtures[0].user}',2,now()+interval '1 day','Fictional staging quota');
    insert into public.corporate_assets(company_id,id,asset_tag,display_name) values
      ('${fixtures[0].company}','${reservationAssets[0]}','CONCURRENT-1','Fictional device 1'),
      ('${fixtures[0].company}','${reservationAssets[1]}','CONCURRENT-2','Fictional device 2');
    commit;`);

  for (const fixture of fixtures) {
    assert.deepEqual(requireData(await fixture.client.rpc("corporate_list_workspaces"), "AAL1 RPC"), []);
    const factor = requireData(await fixture.client.auth.mfa.enroll({ factorType: "totp" }), "Enroll MFA");
    requireData(await fixture.client.auth.mfa.challengeAndVerify({
      factorId: factor.id, code: totp(factor.totp.secret),
    }), "Verify MFA");
  }

  const owner = fixtures[0];
  // Grant this test principal write access to its one randomized fixture key only.
  const fixtureScope = `bucket_id = '${bucket}' and name = '${owner.path}' and auth.uid() = '${owner.user}'::uuid
    and auth.jwt()->>'aal' = 'aal2'`;
  sql(`begin;
    create policy ${fixturePolicy}_insert on storage.objects for insert to authenticated with check (${fixtureScope});
    create policy ${fixturePolicy}_delete on storage.objects for delete to authenticated using (${fixtureScope});
    commit;`);
  mediaWriteEnabled = true;
  requireData(await owner.client.storage.from(bucket).upload(owner.path, "staging media probe"), "Upload test media");
  const tinyLogo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lS8AAAAASUVORK5CYII=", "base64");
  requireData(await owner.client.storage.from(bucket).upload(logoPath, tinyLogo, { contentType: "image/png" }), "Upload company logo");
  logoUploaded = true;
  requireData(await owner.client.rpc("corporate_save_branding", {
    p_company: owner.company, p_logo_path: logoPath, p_accent_color: "#214466",
  }), "Save company branding");
  assert.equal(requireData(await owner.client.rpc("corporate_company_branding", { p_company: owner.company }), "Read branding")[0].logo_path, logoPath);
  assert.ok((await fixtures[1].client.storage.from(bucket).createSignedUrl(logoPath, 30)).error, "Cross-company logo URL signing succeeded");
  assert.ok((await fixtures[1].client.storage.from(bucket).upload(logoPath, tinyLogo, { upsert: true })).error, "Cross-company logo overwrite succeeded");

  for (const [index, fixture] of fixtures.entries()) {
    const foreign = fixtures[1 - index];
    const { client, company } = fixture;
    const workspaces = requireData(await client.rpc("corporate_list_workspaces"), "AAL2 workspace RPC");
    assert.deepEqual(workspaces.map(row => row.company_id), [company]);
    assert.deepEqual(requireData(await client.from("corporate_branches").select("company_id"), "RLS read"), [{ company_id: company }]);
    for (const rpc of ["corporate_people","corporate_directory_access","corporate_inventory_page","corporate_workspace_context","corporate_compliance_page","corporate_allocation_page"]) {
      assert.equal((await client.rpc(rpc, {p_company:foreign.company})).error?.code,"42501");
    }
    assert.equal((await client.rpc("corporate_offboard_batch", {p_company:foreign.company,p_ids:[randomUUID()]})).error?.code,"42501");
    const overview = requireData(await client.rpc("corporate_workspace_summary", { p_company: company }), "Workspace summary");
    assert.equal(overview.asset_read, index === 0);
    assert.equal(overview.assets, index === 0 ? 3 : undefined);
    assert.ok((await client.rpc("corporate_workspace_summary", { p_company: foreign.company })).error,
      "Workspace totals crossed tenants");
    assert.deepEqual(requireData(await client.from("corporate_branches").select().eq("company_id", foreign.company), "Cross-company REST"), []);
    assert.ok((await client.from("corporate_branches").update({ name: "Disallowed" }).eq("company_id", foreign.company)).error, "Cross-company mutation succeeded");
    assert.ok((await client.schema("corporate_private").from("memberships").update({ role: "company_owner" }).eq("actor_id", fixture.user)).error, "Private role mutation succeeded");
    assert.ok((await client.storage.from(bucket).download(foreign.path)).error, "Cross-company media download succeeded");
    assert.ok((await client.storage.from(bucket).createSignedUrl(foreign.path, 30)).error, "Cross-company URL signing succeeded");
    const device = createClient(endpoint, publicKey, options);
    const valid = requireData(await device.rpc("corporate_device_profile", {
      p_identity: fixture.identity, p_credential: fixture.credential,
    }), "Device profile");
    const snapshot = requireData(await device.rpc("corporate_device_snapshot", {
      p_identity:fixture.identity,p_credential:fixture.credential,
    }),"Authorized device snapshot");
    assert.equal(snapshot.accent,index===0 ? "#214466" : null);
    assert.equal(snapshot.evidence,null);
    assert.equal((await device.rpc("corporate_device_snapshot", {
      p_identity:foreign.identity,p_credential:fixture.credential,
    })).error?.code,"42501");
    assert.equal(valid.asset_tag, `HTTP-${index}`);
    assert.ok((await device.rpc("corporate_device_profile", {
      p_identity: foreign.identity, p_credential: fixture.credential,
    })).error, "A device credential accessed another company's device");
  }

  requireData(await owner.client.storage.from(bucket).download(owner.path), "Owner private media download");
  const reservations = await Promise.all(reservationAssets.map(id => owner.client.rpc(
    "corporate_reserve_asset_enrollment", { p_company: owner.company, p_asset: id },
  )));
  assert.equal(reservations.filter(result => !result.error).length, 1, "Concurrent claims did not yield exactly one seat");
  assert.equal(reservations.find(result => result.error)?.error.code, "22023");
  const { signedUrl } = requireData(await owner.client.storage.from(bucket).createSignedUrl(owner.path, 4), "Create signed media URL");
  const liveResponse = await fetch(signedUrl, { cache: "no-store" });
  assert.equal(liveResponse.status, 200);
  assert.equal(await liveResponse.text(), "staging media probe");
  await new Promise(resolve => setTimeout(resolve, 5500));
  const expiredResponse = await fetch(signedUrl, { cache: "no-store", headers: { "Cache-Control": "no-cache" } });
  assert.ok([400, 401, 403].includes(expiredResponse.status), "Storage accepted an expired URL");
  assert.match(await expiredResponse.text(), /expired|exp.{0,5} claim timestamp check failed/i,
    "Storage did not report token expiration");
  requireData(await owner.client.storage.from(bucket).remove([owner.path]), "Remove test media");
  requireData(await owner.client.storage.from(bucket).remove([logoPath]), "Remove test logo");
  logoUploaded = false;
  sql(`begin;
    drop policy ${fixturePolicy}_insert on storage.objects;
    drop policy ${fixturePolicy}_delete on storage.objects;
    commit;`);
  mediaWriteEnabled = false;
  if (process.env.SAFETY_GUARD_BROWSER_JOURNEY === "1") {
    sql(`insert into emilock_private.platform_admins(actor) values ('${fixtures[1].user}');`);
    await checkBrowserJourney(owner, fixtures[1], publicKey, company => browserCompanies.push(company));
    sql(`begin;
      delete from emilock_private.platform_admins where actor='${fixtures[1].user}';
      insert into emilock_private.platform_admins(actor) values ('${owner.user}');
      commit;`);
    await checkBrowserJourney(fixtures[1], owner, publicKey, company => browserCompanies.push(company));
    sql(`delete from emilock_private.platform_admins where actor='${owner.user}';`);
    assert.equal(new Set(browserCompanies).size,2);
    for (const [i,fixture] of fixtures.entries()) {
      assert.equal((await fixture.client.rpc("corporate_inventory_page", {p_company:browserCompanies[1-i]})).error?.code,"42501");
      assert.equal((await fixture.client.rpc("corporate_people", {p_company:browserCompanies[1-i]})).error?.code,"42501");
    }
  }
  if (process.env.SAFETY_GUARD_HTTP_BROWSER === "1") {
    sql(`insert into corporate_private.memberships(company_id,actor_id,role)
      values ('${fixtures[1].company}','${owner.user}','viewer');`);
    await checkBrowserSwitch(owner, fixtures[1], publicKey);
  }
  sql(`begin;
    update corporate_private.memberships set revoked_at=now() where actor_id='${owner.user}';
    update corporate_private.device_identities set revoked_at=now() where id='${owner.identity}';
    commit;`);
  // The browser scenario signs out. The API-only scenario verifies membership revocation with a live session.
  if (process.env.SAFETY_GUARD_HTTP_BROWSER !== "1") {
    assert.deepEqual(requireData(await owner.client.rpc("corporate_list_workspaces"), "Revoked member RPC"), []);
  }
  assert.ok((await createClient(endpoint, publicKey, options).rpc("corporate_device_profile", {
    p_identity: owner.identity, p_credential: owner.credential,
  })).error, "Revoked device credential still works");
  console.log("Staging authenticated HTTP checks passed: MFA, tenant reads, denied mutations, role escalation, human and device revocation, private media, signed URL expiration and concurrent reservations.");
} finally {
  const fixtureCompanyIds = [...fixtures.map(({ company }) => company), ...browserCompanies].map(company => `'${company}'`).join(",");
  const companyIds = "select id from safety_guard_http_cleanup";
  const userIds = fixtures.map(({ user }) => user).filter(Boolean).map(id => `'${id}'`).join(",");
  try {
    if (mediaWriteEnabled) requireData(await fixtures[0].client.storage.from(bucket).remove([fixtures[0].path]), "Clean up test media");
    if (logoUploaded) requireData(await fixtures[0].client.storage.from(bucket).remove([logoPath]), "Clean up test logo");
  } finally {
    sql(`begin;
      create temporary table safety_guard_http_cleanup on commit drop as
      select id from public.shops where id in (${fixtureCompanyIds})
      ${userIds ? `union select company_id from corporate_private.company_applications
        where applicant_id in (${userIds}) and company_id is not null` : ""};
      drop policy if exists ${fixturePolicy}_insert on storage.objects;
      drop policy if exists ${fixturePolicy}_delete on storage.objects;
      delete from corporate_private.support_case_messages where company_id in (${companyIds});
      delete from corporate_private.support_cases where company_id in (${companyIds});
      delete from corporate_private.enrollment_reservations where company_id in (${companyIds});
      delete from corporate_private.device_identities where company_id in (${companyIds});
      delete from corporate_private.seat_requests where company_id in (${companyIds});
      delete from corporate_private.license_changes where allocation_id in (select id from corporate_private.license_allocations where company_id in (${companyIds}));
      delete from corporate_private.license_allocations where company_id in (${companyIds});
      delete from corporate_private.onboarding_progress where company_id in (${companyIds});
      delete from corporate_private.disclosures where company_id in (${companyIds});
      delete from public.corporate_asset_assignments where company_id in (${companyIds});
      delete from public.corporate_employees where shop in (${companyIds});
      ${userIds ? `delete from corporate_private.application_events where application_id in
        (select id from corporate_private.company_applications where applicant_id in (${userIds}));
      delete from corporate_private.company_application_details where application_id in
        (select id from corporate_private.company_applications where applicant_id in (${userIds}));
      delete from corporate_private.company_applications where applicant_id in (${userIds});
      delete from emilock_private.platform_admins where actor in (${userIds});` : ""}
      delete from corporate_private.workspace_activity where company_id in (${companyIds});
      delete from public.corporate_assets where company_id in (${companyIds});
      delete from public.corporate_branches where company_id in (${companyIds});
      delete from corporate_private.memberships where company_id in (${companyIds});
      delete from corporate_private.companies where company_id in (${companyIds});
      delete from public.shops where id in (${companyIds});
      ${userIds ? `delete from auth.users where id in (${userIds});` : ""}
      commit;`);
  }
}

