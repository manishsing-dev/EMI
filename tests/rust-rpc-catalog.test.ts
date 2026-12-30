import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("Rust native RPC catalog derives from the current SQL lineage and covers client contracts", () => {
  const result = spawnSync(process.execPath, ["backend-rust/tools/generate-rpc-catalog.mjs", "--check"], { encoding: "utf8", timeout: 120000 });
  assert.equal(result.status, 0, result.stderr);
  const catalog = JSON.parse(readFileSync("backend-rust/contracts/rpc-catalog.json", "utf8"));
  const tableCatalog = JSON.parse(readFileSync("backend-rust/contracts/table-catalog.json","utf8"));
  assert.ok(tableCatalog.tables.length >= 17);
  assert.ok(tableCatalog.tables.every((table: {rls:boolean})=>table.rls));
  const customer=tableCatalog.tables.find((table: {name:string})=>table.name==="customers");
  assert.equal(customer.columns.find((column: {name:string})=>column.name==="phone").read,false);
  const names = new Set<string>(catalog.entries.map((entry: {name: string}) => entry.name));
  const calls = new Set<string>();
  function scan(path: string) {
    for (const entry of readdirSync(path)) {
      const file = join(path, entry);
      if (statSync(file).isDirectory()) { scan(file); continue; }
      if (!/\.(ts|tsx|kt|mjs|js)$/.test(file)) continue;
      const text = readFileSync(file,"utf8");
      for (const match of text.matchAll(/\.rpc\(\s*["']([a-z][a-z0-9_]*)["']/g)) calls.add(match[1]);
      for (const match of text.matchAll(/\/rest\/v1\/rpc\/([a-z][a-z0-9_]*)/g)) calls.add(match[1]);
    }
  }
  for (const path of ["admin-web/src","customer-web","android-app/src/main","android-admin/src/main","family-guard","supabase/functions"]) scan(path);
  assert.deepEqual([...calls].filter(name => !names.has(name)), []);
  assert.ok(catalog.entries.filter((e: {native_candidate: boolean})=>e.native_candidate).length >= 223);
  const serviceFunctions = catalog.entries.filter((e: {roles: string[]}) => e.roles.every(r=>r==="service_role"));
  assert.ok(serviceFunctions.length>0);
  assert.ok(serviceFunctions.every((e: {native_candidate: boolean})=>!e.native_candidate));
});

test("Rust readiness checks the typed corporate fleet permission projection", () => {
  const frontend = readFileSync("admin-web/src/modules/corporate/lib/fleet-permission-review.ts", "utf8");
  const rust = readFileSync("backend-rust/src/database.rs", "utf8");
  const fields = frontend.match(/const fields = "([^"]+)"/)?.[1].split(",") ?? [];
  const block = rust.match(/const REQUIRED_CAPABILITY_COLUMNS:[\s\S]*?= &\[([\s\S]*?)\];/)?.[1] ?? "";
  const typed = [...block.matchAll(/\("([^"]+)", "([^"]+)"\)/g)].map(m=>[m[1],m[2]]);
  assert.ok(fields.length>10);
  assert.deepEqual(typed.map(t=>t[0]), fields);
  assert.deepEqual(typed.slice(0,3).map(t=>t[1]), ["uuid","uuid","timestamp with time zone"]);
  assert.ok(typed.slice(3).every(t=>t[1]==="boolean"));
  assert.ok(rust.includes("public.corporate_enterprise_recovery_status(uuid,uuid)"));
});
