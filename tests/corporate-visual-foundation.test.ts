import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = (p: string) => readFileSync(p, "utf8");
const ui = "android-app/src/main/java/in/emiguard/portal/ui/";
const generated = read(ui + "EmiGeneratedTokens.kt");
const admin = read("android-admin/src/main/java/in/emiguard/admin/AdminGeneratedTokens.kt");
const corporate = read(ui + "CorporateDesignSystem.kt");
const theme = read(ui + "EmiDesignSystem.kt");
function luminance(hex: string): number {
  const weights = [0.2126, 0.7152, 0.0722];
  return weights.reduce((sum, weight, i) => {
    const s = parseInt(hex.slice(i * 2, i * 2 + 2), 16) / 255;
    return sum + weight * (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  }, 0);
}
function ratio(a: string, b: string): number {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
}
test("corporate semantic status colors share native admin palette and readable small-text contrast", () => {
  for (const mode of ["Light", "Dark", "Ocean", "Editorial"]) {
    const segment = generated.match(new RegExp("object " + mode + " \\{([\\s\\S]*?)\\n    \\}"))?.[1];
    const adminSegment = admin.match(new RegExp("val " + mode.toLowerCase() + " = Palette\\(([\\s\\S]*?)\\n    \\)"))?.[1];
    assert.ok(segment && adminSegment, mode);
    const parse = (s: string) => Object.fromEntries([...s.matchAll(/(?:val )?(\w+) = Color\(0xFF([0-9A-F]{6})\)/g)].map(m => [m[1],m[2]]));
    const palette = parse(segment);
    assert.deepEqual(palette, parse(adminSegment));
    for (const [name] of Object.entries(palette)) {
      assert.ok(corporate.includes(name + " = EmiGeneratedTokens." + mode + "." + name));
    }
    for (const key of ["success","warning","danger","info"]) {
      assert.ok(ratio(palette[key], palette[key+"Soft"]) >= 4.5, mode + " " + key);
    }
  }
  assert.match(theme, /if \(BuildConfig.IS_CORPORATE_MDM\) corporateTokens/);
  assert.match(theme, /if \(BuildConfig.IS_CORPORATE_MDM\) corporateScheme/);
  assert.match(theme, /else EmiTypography/);
  assert.match(corporate, /brandAccent = readableAccent\(\)/);
});
test("corporate-only branding selects distinct icon and preserves merchant retail fallback", () => {
  const gradle = read("android-app/build.gradle");
  assert.ok(gradle.includes("manifestPlaceholders['launcherAppIcon'] = restrictionProfile == 'corporate_mdm' ? '@mipmap/ic_fleet_aegis' : '@mipmap/ic_shivam'"));
  assert.ok(read("android-app/src/main/AndroidManifest.xml").includes('android:icon="${launcherAppIcon}"'));
  assert.match(read("android-app/src/main/res/mipmap-anydpi-v26/ic_fleet_aegis.xml"), /@drawable\/fleet_aegis_mark/);
  assert.match(read(ui+"ShivamBrand.kt"), /if \(BuildConfig.IS_CORPORATE_MDM\) "FleetAegis" else "Shivam Electronics"/);
  assert.ok(read(ui+"ShivamBrand.kt").includes('R.drawable.shivam_electronics'));
  assert.ok(read(ui+"CorporateDeviceHome.kt").includes('Text("FleetAegis"'));
  assert.ok(read(ui+"TheftModeScreen.kt").includes("FleetAegis · Asset Recovery"));
});
