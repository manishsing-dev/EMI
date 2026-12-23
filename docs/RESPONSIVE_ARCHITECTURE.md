# EMIGuard Responsive Architecture

## Viewport Coverage

The layout shell, DataGrid, forms, dialogs, and Design System Preview are built fluidly with CSS Grid/Flexbox and verified across **14 viewport widths**:

`320px, 360px, 375px, 390px, 414px, 480px, 768px, 820px, 1024px, 1280px, 1366px, 1440px, 1920px, 2560px`

## Breakpoints

| Range | Mode | Sidebar | Header | DataGrid |
| --- | --- | --- | --- | --- |
| `>= 1201px` | Desktop | Fixed 224px (collapsible) | Single-row compact | Full grid, sticky headers, resizable columns |
| `1001px – 1200px` | Compact Laptop | Fixed 204px (collapsible) | Single-row compact | Full grid (`priority="3"` hides at `<= 1024px`) |
| `769px – 1000px` | Tablet | Slide-over drawer (`--sidebar-width-mobile`) | Single-row + menu trigger | Priorities 1–2 visible; controlled scroll |
| `<= 768px` | Mobile / Touch | Slide-over drawer | 2-row grid w/ full-width search | Mobile touch targets enforced at **>= 44px** |
| `<= 640px` | Small Mobile | Slide-over drawer | Stacked, safe-area inset aware | Automatic 2-column **record cards** with `data-label` headings |

## Overflow Safety

- `html, body` enforce `max-width: 100%; overflow-x: clip;` so horizontal page scroll is impossible.
- Wide tables scroll exclusively inside `.ds-datagrid-scroll` / `.scroll` containers.
- Mobile dialogs respect `env(safe-area-inset-*)` and `100dvh` keyboard-safe sizing.
- Form controls use `16px` font size on mobile (`<= 760px`) to prevent automatic iOS Safari viewport zoom on focus.

## Mobile Touch Invariant

Even when desktop users select **Compact** density, `@media (max-width: 768px)` automatically overrides:
- `--density-control-h: 44px`
- `--density-nav-item-h: 44px`
- `--density-table-row-h: 48px`
