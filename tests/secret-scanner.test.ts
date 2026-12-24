import assert from "node:assert/strict";
import { test } from "node:test";
import { scanDirectories, scanText } from "../scripts/check-secrets.mjs";

test("secret scanner passes cleanly on the repository with zero false positives", () => {
  const { scanned, findings } = scanDirectories();
  assert.ok(scanned > 50, `Expected >50 scanned files, got ${scanned}`);
  assert.deepEqual(findings, []);
});

test("secret scanner detects real exposed secret literals without suppressing scripts", () => {
  // Construct synthetic test values dynamically so this test file itself stays clean.
  const samples = [
    ["sb_" + "secret_" + "AbCdEfGhIjKlMnOpQrSt", "Supabase secret key"],
    ["service_role = '" + ["eyJhbGciOiJIUzI1NiJ9", "eyJyb2xlIjoic2VydmljZV9yb2xlIn0", "SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c"].join(".") + "'", "Supabase service_role JWT"],
    ["123456789:" + "AA" + "HdqTcvCH1vGWJxfSeofSAs0K5PALDsaw1234", "Telegram bot token"],
    ["AI" + "za" + "SyDummyTestKey1234567890abcdefghijk", "Google API key literal"],
    ["s" + "k-" + "TestSecretValue1234567890abcd", "Secret key literal (sk-)"],
    ["gh" + "p_" + "1234567890abcdefghijklmnopqrstuvwxyz", "GitHub token literal"],
  ];

  for (const [text, expected] of samples) {
    const hits = scanText(text, "scripts/synthetic.ts");
    assert.ok(
      hits.some((h) => h.pattern === expected),
      `Expected scanner to detect ${expected}, got ${JSON.stringify(hits)}`,
    );
  }
});

test("secret scanner ignores bare regex definitions in build scripts", () => {
  const buildRule = `Select-String -Pattern 'sb_secret_|service_role.*eyJ|[0-9]{8,12}:AA[A-Za-z0-9_-]{30,}'`;
  assert.deepEqual(scanText(buildRule, "scripts/build-android.ps1"), []);
});
