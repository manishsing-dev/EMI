import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string) => readFileSync(path, "utf8");

test("only the corporate app profile selects FleetAegis as the launcher label", () => {
  const gradle = read("android-app/build.gradle");
  // The validated profile (not the build type or locale) selects the brand.
  assert.match(
    gradle,
    /def restrictionProfile = providers\.environmentVariable\('EMIGUARD_PROFILE'\)\.orElse\('production'\)\.get\(\)\.toLowerCase\(\)/,
  );
  assert.match(
    gradle,
    /manifestPlaceholders = \[launcherAppLabel: restrictionProfile == 'corporate_mdm' \? 'FleetAegis' : '@string\/app_name'\]/,
  );
  assert.equal((gradle.match(/launcherAppLabel/g) ?? []).length, 1);

  const manifest = read("android-app/src/main/AndroidManifest.xml");
  const application = manifest.match(/<application\b[^>]*>/)?.[0];
  assert.ok(application);
  assert.match(application, /android:label="\$\{launcherAppLabel\}"/);
  const activity = manifest.match(/<activity\s+android:name="\.CustomerActivity"[^>]*>[\s\S]*?<\/activity>/)?.[0];
  assert.ok(activity);
  assert.match(activity, /android.intent.category.LAUNCHER/);
  assert.doesNotMatch(activity, /android:label=/); // inherits the application label.
  const adminReceiver = manifest.match(/<receiver\s+android:name="\.EmiguardDeviceAdminReceiver"[^>]*>/)?.[0];
  assert.ok(adminReceiver);
  assert.match(adminReceiver, /android:label="@string\/app_name"/);
  assert.doesNotMatch(read("android-app/src/corporate_overlay/AndroidManifest.xml"), /android:label=/);
});

test("retail localized names and separate Android admin labels remain unchanged", () => {
  for (const [locale, label] of [["values", "Family Guard"], ["values-hi", "EMIGuard"], ["values-gu", "EMIGuard"]]) {
    const resources = read(`android-app/src/main/res/${locale}/strings.xml`);
    assert.ok(resources.includes(`<string name="app_name">${label}</string>`), locale);
  }
  const admin = read("android-admin/build.gradle");
  for (const label of ["EMIGuard Admin", "EMIGuard Admin Test", "EMIGuard Admin QA"]) {
    assert.ok(admin.includes(`appLabel: '${label}'`), label);
  }
  assert.doesNotMatch(admin, /launcherAppLabel/);
});
