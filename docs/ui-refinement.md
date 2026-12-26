# Shared controls and layout review

The comparison starts at 634d94a on ui/mobile-finance. The simulated owner has all three Sales views and no agreements. The populated dashboard and records use the local demo. The owner fixture can show Reconnecting because it has simulated HTTP transport.

## Measurements

Computed bounds from the Editorial owner fixture, in CSS pixels. The title content measurement excludes the old title's bottom padding.

| Sales measurement | Before | After |
| --- | ---: | ---: |
| Desktop toolbar end to title start | 38 | 8 |
| Desktop title content end to tabs | 50 | 12 |
| Desktop status area height | 96 | 34 |
| Desktop empty message block starts at | 628 | 349 |
| Phone at 360px, title starts at | 90 | 64 |
| Phone at 360px, empty message block starts at | 642 | 375 |

## Implementation

- AppHeader and workspace.scss preserve the existing AppShell. The toolbar becomes translucent only on scroll. The workspace grid owns the 12px section gap. Legacy section, article, nav and strong rules were applying card decoration, margins and KPI sizing to unrelated elements.
- ThemeSelect centralizes the provider binding for staff, portal access and preferences. Single selects use the browser's customizable picker, retaining form semantics. Shared picker tokens control elevation, sizing and mobile sheet placement. Column and action menus use automatic popovers.
- Shared tab styling covers Sales, Dashboard, agreement sections, platform and preferences. Sales keeps its permission-dependent button group. Team, QR and profile sections reuse Tabs and its keyboard handling.
- DataGrid groups mobile filters in BottomSheet and clears active search and filters from EmptyState. Empty tables no longer render column headers. Record fields share a single card. Directory sorting and status controls wrap within the available width.
- No generated or Android tokens changed.

## Reproduction and limits

Set TEST_BROWSER_PATH=/usr/bin/chromium and EMIGUARD_UI_SCREENSHOTS to a writable directory for npm run test:ui and npm run test:browser. The owner comparison uses the latter. The responsive suite covers 684 combinations across 12 widths, plus separate control checks including menu bounds, keyboard selection, nested Escape, focus restoration, alerts, scrolling and clearing filters. Both suites passed. npm run lint:tokens, npm run typecheck, npm test (143 passed) and npm run build:demo passed.

The default npm run build stopped at the missing VITE_EMIGUARD_PRODUCTION_URL guard. The configured build passed with the repository CI fixture variables. The simulated auth tests logged multiple GoTrue client warnings. No live service operations or deployment were performed.

These are Chromium fixture results. Browsers lacking customizable selects retain their platform picker. Verify Safari, physical keyboards and touch devices, and screen readers separately. System screenshots use a light OS preference.
