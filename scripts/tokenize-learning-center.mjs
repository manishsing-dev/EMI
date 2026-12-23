import fs from "node:fs";

const path = "admin-web/learning-center.tsx";
let s = fs.readFileSync(path, "utf8");

const REPLACEMENTS = [
  ["#1d332b", "var(--p-device-hero)"],
  ["#236b4d", "var(--p-emerald-800)"],
  ["#2f855a", "var(--color-success-solid)"],
  ["#4ade80", "var(--p-emerald-400)"],
  ["#64748b", "var(--p-device-muted)"],
  ["#b91c1c", "var(--color-danger-fg)"],
  ["#c4551a", "var(--p-device-accent)"],
  ["#f1f5f9", "var(--p-device-subtle)"],
  ["#fff", "var(--p-neutral-0)"],
];

for (const [from, to] of REPLACEMENTS) {
  s = s.replaceAll(`"${from}"`, `"${to}"`);
  s = s.replaceAll(` ${from}`, ` ${to}`);
}

fs.writeFileSync(path, s, "utf8");
const rem = s.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
console.log(path, "remaining hex:", rem.length, rem);
