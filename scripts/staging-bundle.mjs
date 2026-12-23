import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";

const dir = "supabase/migrations/";
const names = readdirSync(dir)
  .filter((n) => /^\d{14}_\w+\.sql$/.test(n))
  .sort();
if (!names.length) throw Error("No migrations found in " + dir);

const fromArg = process.argv.find((a) => a.startsWith("--from="))?.slice(7);
const fromIndex = fromArg
  ? names.findIndex((n) => n.startsWith(fromArg))
  : Math.max(0, names.findIndex((n) => n.startsWith("20261223000800")));
if (fromIndex < 0) throw Error(`Unknown migration version boundary: ${fromArg}`);

const baseline = names.slice(0, fromIndex);
const pending = names.slice(fromIndex);
if (!pending.length) throw Error("No pending migrations from boundary " + names[fromIndex]);

let sql = `-- EMIGuard forward-only bundle: ${pending[0].slice(0, 14)}..${pending[pending.length - 1].slice(0, 14)} (${pending.length} migration(s))\n`;
sql += `begin;\nset local lock_timeout='4s';\nset local statement_timeout='45s';\n`;
sql += `-- Expected baseline count: ${baseline.length} (review supabase_migrations.schema_migrations before running)\n`;

for (const name of pending) {
  const body = readFileSync(dir + name, "utf8").replace(/^\uFEFF/, "");
  if (/^\s*(commit|rollback|begin)\s*;/im.test(body)) {
    throw Error("Migration contains explicit transaction statement: " + name);
  }
  const version = name.slice(0, 14);
  const label = name.slice(15, -4);
  sql += `\n-- ${name}\n${body}\n`;
  sql += `insert into supabase_migrations.schema_migrations(version,name) values ('${version}','${label}') on conflict (version) do nothing;\n`;
}

mkdirSync("supabase/.temp", { recursive: true });
for (const mode of ["rollback", "commit"]) {
  const trailer =
    (mode === "commit" ? "notify pgrst,'reload schema';\n" : "") +
    `${mode};\nselect 'EMIGUARD_${mode.toUpperCase()}' as result, count(*) as versions from supabase_migrations.schema_migrations;\n`;
  writeFileSync(`supabase/.temp/${mode}.txt`, sql + "\n" + trailer);
}
console.log(`Generated rollback.txt and commit.txt for ${pending.length} migration(s): ${pending.join(", ")}`);
