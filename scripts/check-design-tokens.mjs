#!/usr/bin/env node
/**
 * EMIGuard Design Token Enforcement Check
 * Flags hardcoded hex colors and raw rgb/rgba() literals outside central design tokens
 * and non-style training metadata.
 *
 * Usage: node scripts/check-design-tokens.mjs
 */
import fs from "node:fs";
import path from "node:path";

const ROOTS = ["admin-web", "customer-web"];
const EXCLUDE_FILES = new Set([
  path.normalize("admin-web/src/design-system/tokens/_primitives.scss"),
  path.normalize("admin-web/src/shared/lib/qr-encoder.ts"),
  path.normalize("admin-web/learning-data.ts"), // Text references only
]);

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const RGB_RE = /rgba?\([^)]+\)/gi;
const TOKEN_LAYOUTS = new Set([
  path.normalize("admin-web/src/design-system/utilities/workspace.scss"),
  path.normalize("admin-web/src/modules/auth/auth.css"),
]);
const RAW_LAYOUT_VALUE = /(?:^|[;{])\s*(?:gap|row-gap|column-gap|(?:margin|padding)(?:-[a-z-]+)?|border-radius|font-size|font-weight|line-height)\s*:\s*(-?\d*\.?\d+(?:px|r?em|pt|ch|%)?)(?=\s|;|}|$)/g;

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(css|scss|tsx|ts)$/.test(entry.name)) out.push(path.normalize(full));
  }
  return out;
}

const violations = [];
let checked = 0;

for (const root of ROOTS) {
  for (const file of walk(root)) {
    if (EXCLUDE_FILES.has(file)) continue;
    checked++;
    const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Skip comments & non-color references like "ref #1042"
      if (/^\s*(\/\*|\*|\/\/)/.test(line)) continue;
      if (/\.(css|scss)$/.test(file)) {
        if (TOKEN_LAYOUTS.has(file)) {
          for (const match of line.matchAll(RAW_LAYOUT_VALUE)) {
            const value = match[1];
            if (value !== "0") violations.push({ file, line: i + 1, kind: "layout token", value, text: line.trim() });
          }
        }
        const hexMatches = line.match(HEX_RE) || [];
        for (const h of hexMatches) {
          violations.push({ file, line: i + 1, kind: "hex", value: h, text: line.trim() });
        }
        const rgbMatches = line.match(RGB_RE) || [];
        // Color literals belong only to the central token definitions.
        if (!file.includes(path.join("design-system", "themes")) &&
            !file.includes(path.join("design-system", "tokens"))) {
          for (const r of rgbMatches) {
            violations.push({ file, line: i + 1, kind: "rgb", value: r, text: line.trim() });
          }
        }
      } else {
        // In TSX/TS, flag color literals inside strings attached to style/stroke/fill/color/background
        if (/(style|color|background|fill|stroke|border)/i.test(line)) {
          const hexMatches = line.match(HEX_RE) || [];
          for (const h of hexMatches) {
            violations.push({ file, line: i + 1, kind: "hex", value: h, text: line.trim() });
          }
          const rgbMatches = line.match(RGB_RE) || [];
          for (const r of rgbMatches) {
            violations.push({ file, line: i + 1, kind: "rgb", value: r, text: line.trim() });
          }
        }
      }
    }
  }
}

console.log(`Design token audit scanned ${checked} files (excluded ${EXCLUDE_FILES.size} documented exceptions).`);
if (violations.length) {
  console.error(`Found ${violations.length} design token violation(s):`);
  for (const v of violations.slice(0, 40)) {
    console.error(`  ${v.file}:${v.line} [${v.kind}: ${v.value}] ${v.text}`);
  }
  process.exit(1);
}
console.log("PASS: No hardcoded color violations or raw spacing, radius, and typography values in checked layouts.");
