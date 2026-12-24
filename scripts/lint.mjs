#!/usr/bin/env node
/**
 * Family Guard Static Quality, Security & Token Lint
 * Checks:
 *  1. TypeScript strict type checking (`tsc --noEmit`)
 *  2. Hardcoded color design-token enforcement (`scripts/check-design-tokens.mjs`)
 *  3. Hardcoded secret / credential pattern scan
 *  4. Unsafe DOM / code execution sink scan
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const SCAN_DIRS = ["family-guard", "admin-web", "customer-web", "android-app/src", "supabase/migrations", "scripts"];
const CODE_EXT = /\.(ts|tsx|js|mjs|kt|java|sql|xml)$/;
const IGNORE_FILES = new Set([
  path.normalize("scripts/lint.mjs"),
  path.normalize("scripts/check-design-tokens.mjs"),
]);

const SECRET_PATTERNS = [
  { name: "Supabase secret key", re: /sb_secret_[A-Za-z0-9_-]{8,}/ },
  { name: "Google API key literal", re: /AIza[0-9A-Za-z_-]{35}/ },
  { name: "OpenAI/Stripe secret key literal", re: /\bsk-[A-Za-z0-9]{20,}/ },
  { name: "GitHub token literal", re: /\bghp_[A-Za-z0-9]{30,}/ },
];

const UNSAFE_PATTERNS = [
  { name: "dangerouslySetInnerHTML", re: /\bdangerouslySetInnerHTML\b/ },
  { name: "innerHTML assignment", re: /\.innerHTML\s*=/ },
  { name: "outerHTML assignment", re: /\.outerHTML\s*=/ },
  { name: "document.write call", re: /\bdocument\.write\s*\(/ },
  { name: "eval call", re: /(^|[^.\w])eval\s*\(/ },
  { name: "new Function constructor", re: /\bnew\s+Function\s*\(/ },
];

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "build") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (CODE_EXT.test(entry.name)) out.push(path.normalize(full));
  }
  return out;
}

const findings = [];
let scanned = 0;

for (const dir of SCAN_DIRS) {
  for (const file of walk(dir)) {
    if (IGNORE_FILES.has(file)) continue;
    scanned++;
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (/^\s*(\/\/|\*|\/\*|--)/.test(line)) continue;
      for (const pat of SECRET_PATTERNS) {
        if (pat.re.test(line)) {
          findings.push(`${file}:${i + 1} [secret] ${pat.name}`);
        }
      }
      if (/\.(ts|tsx|js|mjs)$/.test(file)) {
        for (const pat of UNSAFE_PATTERNS) {
          if (pat.re.test(line)) {
            findings.push(`${file}:${i + 1} [unsafe-sink] ${pat.name}`);
          }
        }
      }
    }
  }
}

if (findings.length) {
  console.error("Lint security/safety checks failed:");
  for (const f of findings) console.error("  " + f);
  process.exit(1);
}

console.log(`Static security & unsafe-sink scan passed (${scanned} files).`);

// Run design token check
execFileSync(process.execPath, ["scripts/check-design-tokens.mjs"], { stdio: "inherit" });

// Run TypeScript strict check
const tscBin = path.join("node_modules", ".bin", process.platform === "win32" ? "tsc.cmd" : "tsc");
execFileSync(tscBin, ["--noEmit"], { stdio: "inherit" });
console.log("PASS: Family Guard lint (security + tokens + TypeScript) succeeded.");
