#!/usr/bin/env node
/**
 * EMIGuard Design Token Enforcement Check
 * Flags hardcoded hex colors and raw rgb/rgba() literals outside Layer 1 primitives
 * and documented exceptions (QR SVG encoder & training curriculum metadata).
 *
 * Usage: node scripts/check-design-tokens.mjs
 */
import fs from "node:fs";
import path from "node:path";

const ROOTS = ["admin-web", "customer-web"];
const EXCLUDE_FILES = new Set([
  path.normalize("admin-web/design-system/tokens/primitives.css"),
  path.normalize("admin-web/qr-code.tsx"), // QR SVG requires pure #fff/#111827 for scanner contrast
  path.normalize("admin-web/qr-encoder.ts"),
  path.normalize("admin-web/learning-data.ts"), // Text references only
]);

// Allow-listed transparent / pure-black reset helpers in CSS
const ALLOWED_RGB = new Set(["rgba(0, 0, 0, 0)", "rgba(0,0,0,0)"]);

const HEX_RE = /#[0-9a-fA-F]{3,8}\b/g;
const RGB_RE = /rgba?\([^)]+\)/gi;

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (/\.(css|tsx|ts)$/.test(entry.name)) out.push(path.normalize(full));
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
      if (file.endsWith(".css")) {
        const hexMatches = line.match(HEX_RE) || [];
        for (const h of hexMatches) {
          violations.push({ file, line: i + 1, kind: "hex", value: h, text: line.trim() });
        }
        const rgbMatches = (line.match(RGB_RE) || []).filter((r) => !ALLOWED_RGB.has(r.replace(/\s+/g, "")));
        // Ignore semantic theme rgba declarations inside light.css / dark.css
        if (!file.includes(path.join("design-system", "themes"))) {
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
  console.error(`Found ${violations.length} hardcoded color violation(s):`);
  for (const v of violations.slice(0, 40)) {
    console.error(`  ${v.file}:${v.line} [${v.kind}: ${v.value}] ${v.text}`);
  }
  process.exit(1);
}
console.log("PASS: 0 hardcoded color violations across application CSS and components.");
