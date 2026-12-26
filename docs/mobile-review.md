# Web review · 6278def

The baseline covered 27 fixture views in both light and dark at 12 widths. All 648 geometry checks passed. Screenshots still showed overlapping branch and theme selectors, stacked chrome, a clipped Assigned label, compressed inventory search and a table extending beyond the phone. Payments and Sales offered little indication of additional status choices. The wizard and agreement tabs already provided extensive responsive behavior.

## Implementation checklist

- Separate header controls and keep active filters visible. Keep role restrictions and drawer focus behavior.
- Use shared touch dimensions, focus treatment, safe areas and dialog scrolling.
- Surface collection priorities, consolidate stock controls and adapt the record view.
- Review financial summaries, wizard, authentication, settings and portal interactions.
- Repeat the fixture matrix and compare screenshots. Check actual controls as well as document width.

## Scope

Staff overview, Device Users, Inventory, Sales, Payments, Disputes, Reports, Settings, All Devices, Compatibility, Learning Center and design preview. Sale wizard and agreement overview, device and payments. Staff access, registration, account creation, reset, company application, borrower and guarantor portals. Platform overview, applications, licenses and support. Staff and branches open in Settings. Guarantors also appear within records. Cash shifts, push diagnostics, UPI, returns and corporate management depend on capabilities or entry points outside this demo menu.

## Changes and evidence

[See phone, tablet and desktop comparisons in Light and Dark](ui-review/mobile/README.md). The last group includes Ocean, Editorial, System, empty search, workspace controls and sheet states.

- AppShell keeps the sidebar and existing title. Mobile workspace options separate the theme and branch selectors. Payments replaces Settings in non-clerk quick navigation. Settings remains available through the drawer.
- Shared density rules use the existing touch and navigation tokens. No cross-platform source or generated Android tokens changed. The remote font stylesheet failed TLS verification in cloud Chromium. Both portals now rely on the existing bundled Inter and local serif fallbacks.
- EntityCard places status beside identity where possible. Tabs retain a stable accessible name with a separate count description. The wizard uses a full-height phone dialog. Empty results announce their state.
- Dashboard shows overdue exposure using existing totals. Inventory previously filtered the first page of 12 devices. Filtering now precedes pagination, with 108 devices visible to the demo owner. ViewToggle and BottomSheet reuse existing preferences and keyboard handling.
- Sales and Payments use a status sheet. Payment cards include paid and outstanding amounts. Reports combine category and metric on narrow screens. Device headings use surface text contrast. Settings, sign-in and portal summaries share display, label and spacing improvements.
- The offline demo viewer accepts the current exported statement format alongside the legacy demo format, with the same validation. Production acceptance rules are unchanged.

## Reproduction and limits

Use Node 24 and the lockfile. Start with `npm run demo`. Run `npm run lint:tokens`, `npm run typecheck`, `npm test` and `npm run build:demo`. For Linux Chromium use the following commands. Omitting the browser override retains the Edge default.

```sh
TEST_BROWSER_PATH=/usr/bin/chromium EMIGUARD_UI_SCREENSHOTS=/tmp/emi-review npm run test:ui
TEST_BROWSER_PATH=/usr/bin/chromium npm run test:browser
```

All of these passed, including 143 tests with none skipped. The final responsive run covered 684 combinations, including 27 views in Light and Dark across 320, 360, 375, 390, 414, 480, 768, 1024, 1280, 1440, 1920 and 2560px and the dashboard in three additional modes. Additional interaction checks include theme reload, header overlap, sheet dismissal and focus, reduced-height wizard, agreement keyboard navigation, query deep links and browser Back and Forward. The auth fixture now preserves the verified assurance level on fixture refresh. Incorrect-code and access-denial assertions remain in place.

The default production build stopped at the missing VITE_EMIGUARD_PRODUCTION_URL guard. The same build passed with the CI fixture settings in .github/workflows/ci.yml. No settings were persisted. Fixture logs warn about multiple GoTrue clients. The demo bundle also warns about size and PGlite eval.

The reference was inspected through its published stylesheet. Screenshots are Chromium viewports with fictional data. This does not certify WCAG compliance, actual soft-keyboard or safe-area behavior, physical devices, live services, or every feature-gated screen. MFA was tested through the auth fixture outside the screenshot matrix. Check those separately before release.
