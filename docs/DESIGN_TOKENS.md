# EMIGuard Design Tokens Reference

## Layer 1 — Primitives (`admin-web/src/design-system/tokens/_primitives.scss`)

Application components must **never** reference primitive color tokens (`--p-*`) directly.

| Category | Examples | Notes |
| --- | --- | --- |
| Neutral Slate | `--p-neutral-0` .. `--p-neutral-950` | Crisp fintech canvas, borders, text |
| Obsidian Rail | `--p-rail-950` .. `--p-rail-50` | Persistent dark executive navigation rail |
| Brand Ember | `--p-brand-50` .. `--p-brand-950` | Primary light-mode accent |
| Amber Highlight | `--p-amber-50` .. `--p-amber-950` | Rail & dark-mode primary action accent |
| Status Hues | `--p-emerald-*`, `--p-amber-*`, `--p-rose-*`, `--p-blue-*` | Success, warning, danger, info |
| Spacing | `--p-space-0` .. `--p-space-24` | Strict 4px base increment grid |
| Typography | `--p-font-sans` (`Inter Variable`), `--p-font-mono` | `--p-text-2xs` (11px) to `--p-text-3xl` (28px) |
| Radii | `--p-radius-xs` (4px) .. `--p-radius-2xl` (20px), `--p-radius-full` | Consistent control & card corners |
| Elevation | `--p-shadow-xs` .. `--p-shadow-xl` (+ dark variants) | Restrained fintech depth |
| Motion | `--p-duration-fast` (120ms), `base` (180ms), `slow` (280ms) | Standard cubic-bezier curves |
| Z-Index | `--p-z-sticky` (10) .. `--p-z-tour` (90) | Deterministic stacking context |

## Layer 2 — Semantic Tokens (`themes/light.css`, `themes/dark.css`, `tokens/semantic.css`)

Purpose-based tokens that automatically adapt across light and dark themes:

- **Backgrounds & Surfaces:** `--color-bg-primary`, `--color-bg-secondary`, `--color-surface`, `--color-surface-elevated`, `--color-surface-hover`, `--color-surface-selected`, `--color-rail-bg`
- **Text:** `--color-text-primary`, `--color-text-secondary`, `--color-text-muted`, `--color-text-subtle`, `--color-text-disabled`, `--color-text-on-hero`, `--color-text-link`
- **Actions:** `--color-action-primary-bg/fg`, `--color-action-brand-bg/fg`, `--color-action-secondary-bg/fg/border`, `--color-action-danger-bg/fg`
- **Borders & Focus:** `--color-border-default`, `--color-border-subtle`, `--color-border-strong`, `--color-focus-ring`, `--color-focus-halo`
- **Status:** `--color-{success,warning,danger,info,neutral}-{fg,bg,border,solid}`
- **Charts:** `--color-chart-1` .. `--color-chart-6`, `--color-chart-area`, `--color-chart-grid`

Legacy `.app` aliases (`--bg`, `--card`, `--border`, `--muted`, `--accent`, `--soft`, `--rail`, `--amber`, `--shadow`) bridge directly to Layer 2 semantic tokens.

## Layer 3 — Component Tokens (`tokens/components.css`)

Dedicated tokens exist for Buttons (`--btn-*`), Inputs (`--input-*`), Checkboxes/Switches (`--check-*`, `--switch-*`), DataGrid (`--grid-*`), Cards (`--card-*`), Sidebar (`--sidebar-*`), Header (`--header-*`), Dialogs (`--dialog-*`), Drawers/Sheets (`--drawer-*`, `--sheet-*`), Tooltips (`--tooltip-*`), Badges (`--badge-*`), Tabs (`--tab-*`), Pagination (`--pagination-*`), Toasts (`--toast-*`), Charts (`--chart-*`), Skeletons (`--skeleton-*`), and Mobile Navigation (`--mobile-nav-*`).

## Density Modes (`tokens/density.css`)

Set via `<html data-density="compact|comfortable|spacious">`:

| Token | Compact (default) | Comfortable | Spacious | Mobile (`<= 768px`) |
| --- | --- | --- | --- | --- |
| `--density-control-h` | 34px | 38px | 44px | **44px** |
| `--density-table-row-h` | 40px | 46px | 54px | **48px** |
| `--density-table-head-h` | 36px | 40px | 44px | — |
| `--density-card-pad` | 16px | 20px | 24px | — |
| `--density-nav-item-h` | 36px | 40px | 44px | **44px** |

## Documented Exceptions

1. `admin-web/src/shared/components/qr-code.tsx` / `qr-encoder.ts` — Pure `#ffffff` / `#111827` modules required for physical optical QR scanner contrast.
2. `admin-web/learning-data.ts` — Plain text documentation strings.
3. Static Android simulator bezel/screen preview in `learning-center.css` uses dedicated `--p-device-*` hardware tokens so the mockup stays true to the mobile device frame.
4. Dynamic chart geometry/coordinates (`left`, `top`, `width` percentages) in `admin-web/src/shared/components/charts.tsx` and guided tour spotlight coordinates in `admin-web/guided-tour.tsx`.
