import assert from "node:assert/strict";
import {readFileSync, readdirSync} from "node:fs";
import {test} from "node:test";

test("device restriction flag defaults to false via env override and migration versions are unique", () => {
  const gradle = readFileSync("android-app/build.gradle", "utf8");
  assert.match(gradle, /EMIGUARD_ENABLE_REAL_RESTRICTIONS'\)\.orElse\('false'\)/);
  assert.match(gradle, /buildConfigField 'boolean', 'ENABLE_REAL_RESTRICTIONS', realRestrictions \? 'true' : 'false'/);
  const versions = readdirSync("supabase/migrations").filter(name => name.endsWith(".sql")).map(name => name.split("_")[0]);
  assert.equal(versions.length, new Set(versions).size);
});

test("location preview requires foreground action and never runs in the device worker", () => {
  const manifest = readFileSync("android-app/src/main/AndroidManifest.xml", "utf8");
  assert.doesNotMatch(manifest, /ACCESS_BACKGROUND_LOCATION/);
  const worker = readFileSync("android-app/src/main/java/in/emiguard/portal/DeviceSyncJobService.kt", "utf8");
  assert.doesNotMatch(worker, /getCurrentFix|reportLocation|DeviceRingManager.start/);
});
