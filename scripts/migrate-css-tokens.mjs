import fs from "node:fs";

const MAP = new Map([
  // Neutrals & surfaces
  ["#ffffff", "var(--color-surface)"],
  ["#fff", "var(--color-surface)"],
  ["white", "var(--color-surface)"],
  ["#fafafa", "var(--color-rail-text)"],
  ["#f8fafc", "var(--color-text-on-hero)"],
  ["#f6f7fb", "var(--color-text-primary)"],
  ["#f6f7f9", "var(--color-bg-primary)"],
  ["#f7f7f6", "var(--color-bg-primary)"],
  ["#e6e8ed", "var(--color-border-default)"],
  ["#e7e6e4", "var(--color-border-default)"],
  ["#e4e3e0", "var(--color-text-on-hero-muted)"],
  ["#d4deea", "var(--color-text-on-hero-muted)"],
  ["#d1d3db", "var(--color-text-on-hero-muted)"],
  ["#c5c6cb", "var(--color-rail-text-muted)"],
  ["#c1c2c8", "var(--color-rail-text-muted)"],
  ["#bac4d5", "var(--color-text-muted)"],
  ["#a5a6b1", "var(--color-rail-text-subtle)"],
  ["#87909f", "var(--color-input-placeholder)"],
  ["#677284", "var(--color-text-muted)"],
  ["#646972", "var(--color-text-muted)"],
  ["#4a5d75", "var(--p-neutral-600)"],
  ["#48494d", "var(--color-rail-scrollbar)"],
  ["#414248", "var(--color-hero-track)"],
  ["#393a40", "var(--color-rail-border)"],
  ["#37383f", "var(--color-rail-border)"],
  ["#37383d", "var(--color-rail-border)"],
  ["#353436", "var(--color-rail-active)"],
  ["#343439", "var(--color-rail-hover)"],
  ["#323e50", "var(--color-border-default)"],
  ["#31445c", "var(--p-neutral-700)"],
  ["#314153", "var(--p-neutral-750)"],
  ["#2a2b30", "var(--color-rail-elevated)"],
  ["#253447", "var(--p-neutral-750)"],
  ["#25262b", "var(--color-rail-elevated)"],
  ["#222328", "var(--color-hero-bg)"],
  ["#211909", "var(--color-text-on-accent)"],
  ["#202937", "var(--color-tooltip-bg)"],
  ["#201f23", "var(--color-text-primary)"],
  ["#1c2431", "var(--color-surface)"],
  ["#192332", "var(--color-text-primary)"],
  ["#191a1e", "var(--color-rail-bg)"],
  ["#172536", "var(--color-hero-bg)"],
  ["#111827", "var(--p-neutral-950)"],
  ["#111722", "var(--color-bg-primary)"],

  // Brand / Amber
  ["#fff1e8", "var(--color-accent-soft)"],
  ["#fff1e1", "var(--color-warning-bg)"],
  ["#fff0db", "var(--color-accent-soft)"],
  ["#ffe4cf", "var(--color-avatar-4-bg)"],
  ["#ffedcf", "var(--color-avatar-4-bg)"],
  ["#ffe1c3", "var(--p-amber-200)"],
  ["#ffcda8", "var(--p-brand-200)"],
  ["#ffbd52", "var(--color-rail-accent)"],
  ["#ff995b", "var(--color-accent)"],
  ["#fa631b", "var(--color-accent-bright)"],
  ["#f9995d", "var(--color-focus-ring)"],
  ["#f65d12", "var(--color-accent-bright)"],
  ["#f45c12", "var(--color-accent-bright)"],
  ["#eb580c", "var(--color-action-brand-bg)"],
  ["#ea580c", "var(--color-accent-bright)"],
  ["#e9b165", "var(--color-card-hover-border)"],
  ["#efa331", "var(--color-focus-ring)"],
  ["#e4570e", "var(--color-action-brand-bg)"],
  ["#db4b08", "var(--color-accent)"],
  ["#ce4400", "var(--color-action-brand-hover)"],
  ["#c44808", "var(--color-accent)"],
  ["#b65301", "var(--color-warning-fg)"],
  ["#ac4906", "var(--color-accent)"],
  ["#a14918", "var(--color-avatar-4-fg)"],
  ["#904602", "var(--color-avatar-4-fg)"],
  ["#776149", "var(--p-amber-700)"],
  ["#765025", "var(--color-hero-glow)"],
  ["#402a21", "var(--color-accent-soft)"],
  ["#3d332d", "var(--p-amber-900)"],
  ["#342108", "var(--color-text-on-accent)"],

  // Status: Warning
  ["#fffbeb", "var(--color-warning-bg)"],
  ["#fff7ed", "var(--color-warning-bg)"],
  ["#fed7aa", "var(--color-warning-border)"],
  ["#fcd34d", "var(--color-warning-border)"],
  ["#fdba74", "var(--color-warning-fg)"],
  ["#fde68a", "var(--color-warning-fg)"],
  ["#cb7914", "var(--color-warning-solid)"],
  ["#c2410c", "var(--color-warning-fg)"],
  ["#b45309", "var(--color-warning-border)"],
  ["#92400e", "var(--color-warning-fg)"],
  ["#6b4120", "var(--color-warning-border)"],
  ["#3d2817", "var(--color-warning-bg)"],
  ["#35210a", "var(--color-warning-bg)"],

  // Status: Success
  ["#f0fdf4", "var(--color-success-bg)"],
  ["#ecfdf5", "var(--color-success-bg)"],
  ["#e9f8ef", "var(--color-success-bg)"],
  ["#e5f8f0", "var(--color-success-bg)"],
  ["#dff6eb", "var(--color-success-bg)"],
  ["#dcfce7", "var(--color-success-bg)"],
  ["#d8f6ef", "var(--color-avatar-2-bg)"],
  ["#a7f3d0", "var(--color-success-border)"],
  ["#86efac", "var(--color-success-border)"],
  ["#6ee7b7", "var(--color-success-fg)"],
  ["#4ade80", "var(--color-success-fg)"],
  ["#19aa86", "var(--color-success-solid)"],
  ["#169466", "var(--color-success-solid)"],
  ["#10b981", "var(--color-success-solid)"],
  ["#08805e", "var(--color-success-fg)"],
  ["#047857", "var(--color-success-fg)"],
  ["#14664a", "var(--color-success-fg)"],
  ["#15803d", "var(--color-success-fg)"],
  ["#165e39", "var(--color-success-fg)"],
  ["#166534", "var(--color-success-fg)"],
  ["#187560", "var(--color-avatar-2-fg)"],
  ["#1f5c4a", "var(--color-success-border)"],
  ["#2b8a5a", "var(--color-success-border)"],
  ["#2c7a57", "var(--color-success-border)"],
  ["#14532d", "var(--color-success-bg)"],
  ["#143629", "var(--color-success-bg)"],
  ["#12332a", "var(--color-success-bg)"],
  ["#0d2b1c", "var(--color-success-bg)"],

  // Status: Danger
  ["#fef2f2", "var(--color-danger-bg)"],
  ["#fdecec", "var(--color-danger-bg)"],
  ["#ffebee", "var(--color-danger-bg)"],
  ["#ffe9e5", "var(--color-danger-bg)"],
  ["#fee2e2", "var(--color-danger-bg)"],
  ["#fecaca", "var(--color-danger-border)"],
  ["#fca5a5", "var(--color-danger-fg)"],
  ["#ffaca0", "var(--color-danger-fg)"],
  ["#df4343", "var(--color-danger-fg)"],
  ["#dc2626", "var(--color-danger-solid)"],
  ["#d14343", "var(--color-danger-border)"],
  ["#c93540", "var(--color-danger-fg)"],
  ["#be4037", "var(--color-danger-fg)"],
  ["#b91c1c", "var(--color-danger-fg)"],
  ["#a82020", "var(--color-danger-fg)"],
  ["#9e3028", "var(--color-danger-fg)"],
  ["#991b1b", "var(--color-danger-fg)"],
  ["#8f3535", "var(--color-danger-border)"],
  ["#7a2d2d", "var(--color-danger-border)"],
  ["#450a0a", "var(--color-danger-bg)"],
  ["#421c1c", "var(--color-danger-bg)"],
  ["#3f1c1c", "var(--color-danger-bg)"],
  ["#3b1212", "var(--color-danger-bg)"],

  // Status: Info
  ["#eff6ff", "var(--color-info-bg)"],
  ["#ebf1ff", "var(--color-info-bg)"],
  ["#dbeafe", "var(--color-avatar-1-bg)"],
  ["#bfdbfe", "var(--color-info-border)"],
  ["#93c5fd", "var(--color-info-fg)"],
  ["#3668bd", "var(--color-avatar-1-fg)"],
  ["#345ec9", "var(--color-info-fg)"],
  ["#2f4d7f", "var(--color-info-border)"],
  ["#1d4ed8", "var(--color-info-fg)"],
  ["#1e3a8a", "var(--color-info-fg)"],
  ["#1e2d4a", "var(--color-info-bg)"],
  ["#172554", "var(--color-info-bg)"],

  // Avatar extras
  ["#eee8ff", "var(--color-avatar-0-bg)"],
  ["#7150bb", "var(--color-avatar-0-fg)"],
  ["#fce3ee", "var(--color-avatar-3-bg)"],
  ["#a24068", "var(--color-avatar-3-fg)"],

  // Alpha shadows / overlays
  ["#0f172a80", "var(--color-backdrop)"],
  ["#14151b80", "var(--color-backdrop)"],
  ["#0b122038", "var(--shadow-dialog)"],
  ["#12131942", "var(--shadow-dialog)"],
  ["#18273b04", "rgba(0,0,0,0)"],
  ["#25211b04", "rgba(0,0,0,0)"],
  ["#25211b06", "rgba(0,0,0,0)"],
  ["#bc50111c", "rgba(0,0,0,0)"],
  ["#f7a03238", "var(--color-focus-halo)"],
  ["#0001", "rgba(0,0,0,0)"],
  ["#0002", "rgba(0,0,0,0)"],
  ["#ffffff16", "color-mix(in srgb, var(--p-neutral-0) 9%, transparent)"],
]);

for (const file of ["admin-web/style.css", "admin-web/retail.css"]) {
  let content = fs.readFileSync(file, "utf8");

  // Replace box-shadow literals containing hex alpha with semantic elevation tokens
  content = content
    .replace(/box-shadow:\s*0 24px 64px #0b122038;/g, "box-shadow: var(--shadow-dialog);")
    .replace(/box-shadow:\s*0 30px 100px #12131942;/g, "box-shadow: var(--shadow-dialog);")
    .replace(/box-shadow:\s*0 2px 4px #18273b04;/g, "box-shadow: var(--shadow-card);")
    .replace(/box-shadow:\s*0 2px 3px #bc50111c;/g, "box-shadow: var(--shadow-card);")
    .replace(/box-shadow:\s*0 3px 6px #0001;/g, "box-shadow: var(--shadow-card);")
    .replace(/box-shadow:\s*0 1px 5px #0002;/g, "box-shadow: var(--shadow-card);")
    .replace(/box-shadow:\s*0 4px 14px #0002;/g, "box-shadow: var(--shadow-popover);")
    .replace(/box-shadow:\s*0 4px 12px #f7a03238;/g, "box-shadow: 0 0 0 3px var(--color-focus-halo);")
    .replace(/--shadow:\s*0 3px 5px #25211b04, 0 10px 28px #25211b06;/g, "--shadow: var(--shadow-card);");

  // Replace hex colors case-insensitively
  content = content.replace(/#[0-9a-fA-F]{3,8}\b/g, (m) => {
    const token = MAP.get(m.toLowerCase());
    return token ?? m;
  });

  // Replace legacy hardcoded .app / .dark / .app:not(.dark) token blocks so they stay pure bridge
  content = content.replace(
    /\.app\s*\{\s*--bg:[^}]+?\}/,
    `.app {
  --nav: var(--sidebar-width);
  background: var(--bg);
  min-height: 100vh;
}`,
  );
  content = content.replace(
    /\.dark\s*\{\s*--bg:[^}]+?\}/,
    `.dark {
  color: var(--color-text-primary);
}`,
  );
  content = content.replace(
    /\.app:not\(\.dark\)\s*\{\s*--bg:[^}]+?\}/,
    `.app:not(.dark) {
  color: var(--color-text-primary);
}`,
  );

  // Replace font family & hardcoded z-index layers
  content = content.replace(
    /14px "Inter Variable",\s*sans-serif/g,
    'var(--type-body) var(--font-sans)',
  );

  // Replace pure rgba(0,0,0,0) leftovers if any
  content = content.replace(/rgba\(0,0,0,0\)/g, "transparent");

  fs.writeFileSync(file, content, "utf8");
  const remaining = content.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  console.log(file, "remaining hex:", remaining.length, remaining);
}
