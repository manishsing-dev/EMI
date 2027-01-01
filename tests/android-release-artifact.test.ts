import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

test("Android verifier retains all fail-closed checks despite verbose tools", () => {
  const dir = mkdtempSync(join(tmpdir(), "android-artifact-fixture-"));
  const signer = "a".repeat(64);
  try {
    const sdk = join(dir, "sdk");
    const tools = join(sdk, "build-tools", "36.0.0");
    mkdirSync(tools, { recursive: true });
    mkdirSync(join(sdk, "build-tools", "37.0.0"), { recursive: true });
    const bin = join(dir, "bin");
    mkdirSync(bin);
    const script = (path: string, body: string) => writeFileSync(path, "#!/bin/bash\nset -euo pipefail\n" + body, { mode: 0o700 });
    script(join(tools, "apksigner"), '[[ "$CASE" != bad-apk ]] || exit 1\nprintf "Signer #1 certificate SHA-256 digest: %s\\n" '+signer+'\nprintf "%0100000d\\n" 1');
    script(join(tools, "aapt2"), 'if [[ "$CASE" == wrong-package ]]; then echo "package: name=\'other\'"; else echo "package: name=\'in.emiguard.portal\'"; fi\nif [[ "$CASE" == debug ]]; then echo application-debuggable; fi\nexit 0');
    script(join(bin, "jarsigner"), '[[ "$CASE" != bad-aab ]] || exit 1\nif [[ "$CASE" == unsigned ]]; then echo "jar is unsigned."; else echo "jar verified."; fi\nprintf "%0100000d\\n" 1');
    const apk = join(dir, "test.apk");
    const aab = join(dir, "test.aab");
    writeFileSync(apk, "fixture");
    writeFileSync(aab, "fixture");
    const run = (kind: string, expected = signer) => spawnSync("bash", [fileURLToPath(new URL("../scripts/verify-android-release-artifact.sh", import.meta.url)), apk, aab, "in.emiguard.portal", expected], {
      env: { ...process.env, ANDROID_HOME: sdk, PATH: bin + delimiter + process.env.PATH, CASE: kind }, encoding: "utf8",
    });
    const good = run("valid");
    assert.equal(good.status, 0, good.stderr);
    assert.match(good.stdout, /Non-debuggable: yes/);
    for (const [kind, diagnostic] of [
      ["bad-apk", /APK signature verification failed/],
      ["wrong-package", /APK package differs/],
      ["debug", /unexpectedly debuggable/],
      ["bad-aab", /AAB signature verification command failed/],
      ["unsigned", /not reported as signed and verified/],
     ] as const) {
      const result = run(kind);
      assert.notEqual(result.status, 0, kind);
      assert.match(result.stderr, diagnostic);
    }
    assert.match(run("valid", "b".repeat(64)).stderr, /signer differs/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
