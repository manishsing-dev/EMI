import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, sign, verify } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

test("corporate_mdm profile enables all Device Owner restriction flags while keeping production false and invariants true", () => {
  const cfg = JSON.parse(readFileSync("config/device-restriction-config.json", "utf8"));

  assert.equal(cfg.invariants.unlockAlwaysAllowed, true);
  assert.equal(cfg.invariants.stopRingAlwaysAllowed, true);
  assert.equal(cfg.invariants.releaseAlwaysAllowed, true);

  assert.ok(cfg.profiles.corporate_mdm, "Missing profiles.corporate_mdm");
  for (const [k, v] of Object.entries(cfg.profiles.corporate_mdm)) {
    assert.equal(v, true, `corporate_mdm.${k} should be true`);
  }
  for (const [k, v] of Object.entries(cfg.profiles.production)) {
    assert.equal(v, false, `legacy consumer EMI production.${k} must remain false`);
  }

  execFileSync(process.execPath, ["scripts/generate-restriction-flags.mjs", "--check"], { stdio: "pipe" });
});

test("corporate_mdm is wired across Android Gradle, PolicyEngine, FinancingProvider, BootCompletedReceiver, Vite, Admin Web, and SQL migrations", () => {
  const gradle = readFileSync("android-app/build.gradle", "utf8");
  assert.ok(gradle.includes("corporate_mdm"));
  assert.ok(gradle.includes("IS_CORPORATE_MDM"));
  assert.ok(gradle.includes("RESTORE_SIGNING_PUBLIC_KEY"));

  const policy = readFileSync("android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt", "utf8");
  assert.ok(policy.includes("corporateMdmMode: Boolean = false"));
  assert.ok(policy.includes("restorationDeadlineEd25519"));
  assert.ok(policy.includes("shouldSkipStaleCommand"));
  assert.ok(policy.includes("isWipeCommand"));

  const provider = readFileSync("android-app/src/main/java/in/emiguard/portal/FinancingProvider.kt", "utf8");
  assert.ok(provider.includes("CorporateMdmProvider"));
  assert.ok(provider.includes("CORPORATE_MDM"));

  const control = readFileSync("android-app/src/main/java/in/emiguard/portal/DeviceControlManager.kt", "utf8");
  assert.ok(control.includes("wipeCorporateDevice"));
  assert.ok(control.includes("wipeData(0)"));

  const receiver = readFileSync("android-app/src/main/java/in/emiguard/portal/EmiguardDeviceAdminReceiver.kt", "utf8");
  assert.ok(receiver.includes("BootCompletedReceiver"));

  const manifest = readFileSync("android-app/src/main/AndroidManifest.xml", "utf8");
  assert.ok(manifest.includes("BOOT_COMPLETED"));
  assert.ok(!manifest.includes("READ_CONTACTS"));
  assert.ok(!manifest.includes("READ_SMS"));
  assert.ok(!manifest.includes("READ_CALL_LOG"));

  const ui = readFileSync("android-app/src/main/java/in/emiguard/portal/ui/EmiCustomerApp.kt", "utf8");
  assert.ok(ui.includes("Company Asset & Employee Details"));
  assert.ok(ui.includes("Company-managed device notice"));
  assert.ok(ui.includes("readActualOsState"));

  const vite = readFileSync("vite.config.ts", "utf8");
  assert.ok(vite.includes('"corporate_mdm"'));

  const consolePath = "admin-web/src/modules/corporate/pages/corporate-mdm.tsx";
  assert.ok(existsSync(consolePath));
  const webConsole = readFileSync(consolePath, "utf8");
  assert.ok(webConsole.includes("issue_corporate_remote_wipe"));
  assert.ok(webConsole.includes("corporate_upsert_employee"));
  assert.ok(webConsole.includes("corporate_assign_device"));
  assert.ok(webConsole.includes("corporate_return_device"));
  assert.ok(webConsole.includes("awaiting_google_enterprise"));
});

test("corporate MDM SQL migrations enforce platform_admin guard, aal2 owner checks, RLS, and remote wipe confirmation", () => {
  const m1 = readFileSync("supabase/migrations/20261224002700_corporate_mdm_mode.sql", "utf8");
  assert.ok(m1.includes("management_mode"));
  assert.ok(m1.includes("shop_mode <> 'corporate_mdm'"));

  const m2 = readFileSync("supabase/migrations/20261224002800_corporate_mdm_full.sql", "utf8");
  assert.ok(m2.includes("emilock_private.platform_admins"));
  assert.ok(m2.includes("guard_shop_management_mode"));
  assert.ok(m2.includes("public.issue_corporate_remote_wipe"));
  assert.ok(m2.includes("Asset ID confirmation does not match"));
  assert.ok(m2.includes("public.corporate_employees"));
  assert.ok(m2.includes("public.corporate_device_assignments"));
  assert.ok(m2.includes("public.corporate_managed_apps"));
  assert.ok(m2.includes("enable row level security"));
});

test("Ed25519 offline restoration signature matches sign-restore-code message format", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const loanId = "11111111-2222-3333-4444-555555555555";
  const expires = Math.floor(Date.now() / 1000) + 300;
  const message = `EMIGUARD-RESTORE-ED25519:${loanId}:${expires}`;
  const sig = sign(null, Buffer.from(message, "utf8"), privateKey);

  assert.equal(verify(null, Buffer.from(message, "utf8"), publicKey, sig), true);
  assert.equal(verify(null, Buffer.from(`${message}-tampered`, "utf8"), publicKey, sig), false);

  const signerSrc = readFileSync("supabase/functions/sign-restore-code/index.ts", "utf8");
  assert.ok(signerSrc.includes("EMIGUARD-RESTORE-ED25519:${loan}:${expires}"));
  const engineSrc = readFileSync("android-app/src/main/java/in/emiguard/portal/DevicePolicyEngine.kt", "utf8");
  assert.ok(engineSrc.includes("EMIGUARD-RESTORE-ED25519:${parsed.loanId}:${parsed.expires}"));
});

test("docs/corporate-mdm.md exists and documents required operational steps", () => {
  assert.ok(existsSync("docs/corporate-mdm.md"));
  const doc = readFileSync("docs/corporate-mdm.md", "utf8");
  for (const term of ["keystore", "Firebase", "Ed25519", "Managed Google Play", "QR", "Remote wipe", "Factory-Reset"]) {
    assert.ok(doc.toLowerCase().includes(term.toLowerCase()), `docs/corporate-mdm.md missing topic: ${term}`);
  }
});

test("update-apk-metadata.mjs computes 43-char Base64URL SHA-256 and rejects non-HTTPS URLs", () => {
  const out = execFileSync(
    process.execPath,
    [
      "scripts/update-apk-metadata.mjs",
      "--apk", "package.json",
      "--url", "https://github.com/manishsing-dev/EMI/releases/download/v1/SafetyGuard-MDM.apk",
      "--dry-run",
    ],
    { encoding: "utf8" },
  );
  const parsed = JSON.parse(out);
  assert.equal(parsed.dryRun, true);
  assert.match(parsed.apk_sha256, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(parsed.apk_download_url, "https://github.com/manishsing-dev/EMI/releases/download/v1/SafetyGuard-MDM.apk");

  assert.throws(() =>
    execFileSync(
      process.execPath,
      ["scripts/update-apk-metadata.mjs", "--apk", "package.json", "--url", "http://insecure.example/app.apk", "--dry-run"],
      { stdio: "pipe" },
    ),
  );
});

test("Super Admin portal (#/super-admin) is locked exclusively to msms5476@gmail.com and supports 0-shop standalone boot", () => {
  const constantsSrc = readFileSync("admin-web/src/shell/constants.ts", "utf8");
  assert.ok(constantsSrc.includes('SUPER_ADMIN_EMAIL = "msms5476@gmail.com"'));
  assert.ok(constantsSrc.includes('SUPER_ADMIN_HASH = "#/super-admin"'));

  const hookSrc = readFileSync("admin-web/src/app/hooks/usePlatformAdmin.ts", "utf8");
  assert.ok(hookSrc.includes('sb.rpc("is_platform_admin")'));
  assert.ok(hookSrc.includes("email === SUPER_ADMIN_EMAIL"));

  const pageSrc = readFileSync("admin-web/src/modules/corporate/pages/PlatformSuperAdminPage.tsx", "utf8");
  assert.ok(pageSrc.includes("userEmail.trim().toLowerCase() !== SUPER_ADMIN_EMAIL"));
  assert.ok(pageSrc.includes('"overview"') && pageSrc.includes('"applications"') && pageSrc.includes('"keys"') && pageSrc.includes('"support"'));

  const authSrc = readFileSync("admin-web/src/modules/auth/pages/auth.tsx", "utf8");
  assert.ok(authSrc.includes("identity.current.trim().toLowerCase() === SUPER_ADMIN_EMAIL"));
  assert.ok(authSrc.includes("<PlatformSuperAdminPage"));
  assert.ok(authSrc.includes("SUPER_ADMIN_HASH"));
});
