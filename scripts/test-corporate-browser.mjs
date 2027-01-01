// Run the existing synthetic corporate UI regressions in sequence. No hosting,
// live credentials, device actions, or service setup are part of this runner.
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const suites = [
  "asset-history", "branding", "compliance-report", "fleet-archive", "hosted-client",
  "license-allocation", "platform-overview", "seat-requests", "setup",
  "support-inbox",
];

if (process.argv.length !== 2) {
  console.error("This runner accepts no arguments. Use EMI_CHROMIUM_PATH for a local browser binary.");
  process.exit(2);
}

// Vite can load env files even when tests provide explicit mock API values.
// Refuse any locally configured checkout instead of reading or modifying it.
if (readdirSync(root).some(name => name.startsWith(".env") && name !== ".env.example")) {
  console.error("Local corporate QA requires a clean checkout with no configured .env files. Use a separate checkout.");
  process.exit(2);
}

const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
  !/^(VITE_|SUPABASE_|EMIGUARD_|FIREBASE_|PG|DATABASE_URL$)/i.test(name),
));
const failures = [];
for (const name of suites) {
  console.log(`\n=== Corporate browser fixture: ${name} ===`);
  const result = spawnSync(process.execPath, [resolve(root, `tests/corporate-${name}-browser.mjs`)], {
    cwd: root, env, stdio: "inherit", timeout: 120_000,
  });
  if (result.status !== 0) {
    failures.push(name);
    if (result.error) console.error(`Fixture ${name}: ${result.error.code ?? "execution failed"}`);
  }
}
console.log(`\nCorporate synthetic browser regressions: ${suites.length - failures.length}/${suites.length} passed.`);
if (failures.length) {
  console.error(`Failed: ${failures.join(", ")}`);
  process.exitCode = 1;
}
