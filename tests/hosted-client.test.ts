import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

test("hosted client connection caches one verified origin/key pair after the demo guard", () => {
  const source = readFileSync("admin-web/src/shared/lib/hosted.ts", "utf8");
  const connection = source.slice(source.indexOf("export function connect()"), source.indexOf("export type Membership"));
  assert.match(connection, /if \(import\.meta\.env\.MODE === "demo" \|\| typeof window === "undefined"\) return null;/);
  assert.match(connection, /if \(!config\) return null;/);
  assert.match(connection, /staffConnection\.origin === url && staffConnection\.publicKey === key\s+\? staffConnection\.client\s+: null;/);
  assert.ok(connection.indexOf("if (staffConnection)") < connection.indexOf("createClient(url, key"));
  assert.match(connection, /staffConnection = \{ origin: url, publicKey: key, client \};\s+return client;/);
  assert.match(connection, /storageKey: "emiguard-staff"/);
});
