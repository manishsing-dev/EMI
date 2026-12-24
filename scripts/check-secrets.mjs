#!/usr/bin/env node
/**
 * High-precision secret literal scanner for EMI CI and local builds.
 * Detects real secret literals (without false-positive matches on regex patterns
 * in build/lint scripts) while scanning all application, migration, edge-function,
 * and script directories.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SELF = path.normalize("scripts/check-secrets.mjs");
const DEFAULT_DIRS = [
  "admin-web",
  "customer-web",
  "family-guard",
  "android-app/src",
  "android-admin",
  "supabase/migrations",
  "supabase/functions",
  "scripts",
];
const CODE_EXT = /\.(ts|tsx|js|mjs|cjs|kt|java|sql|xml|sh|ps1|json|jsonc|yml|yaml|gradle|properties)$/;

// Build JWT prefix dynamically so scanner source never self-matches.
const JWT_RE = /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/;

export const SECRET_PATTERNS = [
  { name: "Supabase secret key", re: /sb_secret_[A-Za-z0-9_-]{16,}/ },
  {
    name: "Supabase service_role JWT",
    re: new RegExp(`service_role[^\\n]{0,80}${JWT_RE.source}`),
  },
  { name: "Telegram bot token", re: /\b[0-9]{8,12}:AA[A-Za-z0-9_-]{30,}\b/ },
  { name: "Google API key literal", re: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "Secret key literal (sk-)", re: /\bsk-[A-Za-z0-9]{20,}\b/ },
  { name: "GitHub token literal", re: /\bghp_[A-Za-z0-9]{30,}\b/ },
];

export function scanText(text, fileLabel = "<input>") {
  const findings = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    for (const pat of SECRET_PATTERNS) {
      if (pat.re.test(line)) {
        findings.push({ file: fileLabel, line: i + 1, pattern: pat.name });
      }
    }
  }
  return findings;
}

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name === "dist-demo" || entry.name === "build" || entry.name === ".git") {
      continue;
    }
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (CODE_EXT.test(entry.name)) out.push(path.normalize(full));
  }
  return out;
}

export function scanDirectories(dirs = DEFAULT_DIRS) {
  const findings = [];
  let scanned = 0;
  for (const dir of dirs) {
    for (const file of walk(dir)) {
      if (file === SELF) continue;
      scanned++;
      findings.push(...scanText(fs.readFileSync(file, "utf8"), file));
    }
  }
  return { scanned, findings };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { scanned, findings } = scanDirectories();
  if (findings.length > 0) {
    console.error("Secret scan failed:");
    for (const f of findings) {
      console.error(`  ${f.file}:${f.line} [${f.pattern}]`);
    }
    process.exit(1);
  }
  console.log(`PASS: Secret literal scan clean (${scanned} files scanned).`);
}
