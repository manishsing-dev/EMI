import fs from "node:fs";

let s = fs.readFileSync("admin-web/style.css", "utf8");
s = s.replace(
  /(\.financing-hero\s*\{[^}]*?)color:\s*var\(--color-surface\);/g,
  "$1color: var(--color-text-on-hero);",
);
s = s.replace(
  /(\.financing-hero \.outline:hover\s*\{[^}]*?)color:\s*var\(--color-surface\);/g,
  "$1color: var(--color-text-on-hero);",
);
s = s.replace(
  /(\.wizard-step\.(?:active|done) \.wizard-step-num\s*\{[^}]*?)color:\s*var\(--color-surface\);/g,
  "$1color: var(--color-text-on-accent);",
);
s = s.replace(
  /border:\s*1\.5px solid var\(--color-surface\);/g,
  "border: 1.5px solid var(--color-rail-bg);",
);
s = s.replace(
  /(\.primary(?::hover)?\s*\{[^}]*?)color:\s*var\(--color-surface\);/g,
  "$1color: var(--color-text-on-accent);",
);
s = s.replace(
  /(\.tip\s*\{[^}]*?)color:\s*var\(--color-surface\);/g,
  "$1color: var(--color-tooltip-fg);",
);
s = s.replace(
  /(\.qr-svg\s*\{[^}]*?)background:\s*var\(--color-surface\);/g,
  "$1background: var(--p-neutral-0);",
);
s = s.replace(
  /\.app\.dark \.primary,\s*\.app dialog \.primary/g,
  ".app.dark .primary,\n  .app dialog .primary",
);
fs.writeFileSync("admin-web/style.css", s, "utf8");

let r = fs.readFileSync("admin-web/retail.css", "utf8");
r = r.replace("--nav: 218px;", "--nav: var(--sidebar-width);");
r = r.replace(/(\.app aside \.brand\s*\{[^}]*?)color:\s*var\(--color-surface\);/g, "$1color: var(--color-rail-text);");
r = r.replace(/(\.app aside \.shop,[\s\S]*?\.app aside \.outline\s*\{[^}]*?)color:\s*var\(--color-surface\);/g, "$1color: var(--color-rail-text);");
r = r.replace(/(\.app \.primary\s*\{[^}]*?)color:\s*var\(--color-surface\);/g, "$1color: var(--color-action-primary-fg);");
r = r.replace(/(\.app header \.search input\s*\{[^}]*?)color:\s*var\(--color-surface\);/g, "$1color: var(--color-rail-text);");
r = r.replace(/(\.app header \.bell\s*\{[^}]*?)color:\s*var\(--color-surface\);/g, "$1color: var(--color-rail-text);");
r = r.replace(/(\.app header option\s*\{[^}]*?)color:\s*var\(--color-surface\);/g, "$1color: var(--color-rail-text);");
r = r.replace(/(\.app \.metrics button:first-child\s*\{[^}]*?)color:\s*var\(--color-surface\);/g, "$1color: var(--color-text-on-hero);");
r = r.replace(/(\.app \.agreement-hero\s*\{[^}]*?)color:\s*var\(--color-surface\);/g, "$1color: var(--color-text-on-hero);");
r = r.replace(
  /--control-height:\s*36px;[\s\S]*?--record-gap:\s*16px;/,
  "/* Density tokens inherited from design-system/tokens/_density.scss & _components.scss */",
);
r = r.replace(
  /\.app\s*\{\s*--record-text:\s*14px;[\s\S]*?--record-gap:\s*16px;\s*\}/,
  ".app {\n    /* Record tokens inherited from design-system/tokens/_components.scss */\n  }",
);
fs.writeFileSync("admin-web/retail.css", r, "utf8");

// Report any remaining color: var(--color-surface) lines
for (const file of ["admin-web/style.css", "admin-web/retail.css"]) {
  const lines = fs.readFileSync(file, "utf8").split(/\r?\n/);
  const hits = lines
    .map((l, i) => ({ line: i + 1, text: l }))
    .filter((x) => /[^-]color:\s*var\(--color-surface\)/.test(x.text));
  console.log(file, "remaining color:var(--color-surface):", hits.length, hits);
}
