# EMIGuard UI Migration Report

## Summary

| Metric | Before | After |
| --- | --- | --- |
| Design-token architecture | Ad-hoc `.app` CSS variables across 6 stylesheets | 3-layer system (`primitives` → `semantic` → `components`) + `light`/`dark` themes + 3 density modes |
| Hardcoded hex colors in CSS (`style.css`, `retail.css`, `learning-center.css`, `admin-web/src/modules/auth/auth.css`, `integrations.css`, `test-device.css`) | **271** | **0** |
| Hardcoded color literals in application TSX/TS (`charts.tsx`, `learning-center.tsx`, `enrollment-scan.tsx`, etc.) | **32** | **0** (excl. QR SVG contrast exception) |
| Automated token lint (`npm run lint:tokens`) | None | Active (`scripts/check-design-tokens.mjs`, **0 violations** across 68 scanned files) |
| Shared DataGrid implementation | Legacy `Grid` without mobile card view, density tokens, skeletons, or bulk action bar | Centralized `DataGrid` in `design-system/components/DataGrid.tsx`; `grid.tsx` delegates directly |
| Design-system preview route | None | Lazy-loaded `design-system-preview.tsx` (`13.42 kB` / `4.57 kB` gzip) |
| Unified Sale Workspace | Flat long modal | Sticky section jump tabs (`Terms`, `Device & Security`, `Enrollment`, `Schedule`, `Payments`) while keeping every action & permission guard intact |
| Theme switching | Checkbox in Settings requiring manual `.dark` class only | `DesignSystemProvider` with instant Light/Dark/System switching, OS sync, zero-flash `<head>` init, and header toggle |
| Display density | Fixed | Global `compact` (default), `comfortable`, and `spacious` modes; mobile always enforces `>= 44px` touch targets |

## Modules Audited & Migrated

All 17 admin routes + customer portal + auth + guarantor portal + branch workspace were inspected and migrated via the token bridge and component updates:

1. Dashboard / Overview (KPI cards, PortfolioPulse, Operations, Trend & Breakdown charts)
2. Customers directory & KYC documents
3. Inventory directory & Android registration scan
4. Sales workspace (DataGrid + unified Agreement Details modal w/ jump tabs)
5. Collections & Cash ledger
6. Disputes
7. Reports & Cash close
8. Settings (Appearance theme & Display density controls added, ComplianceSettings, Integrations, BranchAdmin, Staff)
9. Device financing control centre
10. Guarantors & Guarantor Portal
11. Device compatibility registry
12. Learning Center (CSS + TSX tokenized, phone mockup uses `--p-device-*` hardware tokens)
13. Cash management / Shifts
14. Push diagnostics
15. Payments & Owner UPI QR
16. Returns & refunds
17. Design system preview (new internal reference route)
18. Authentication (`admin-web/src/modules/auth/auth.css`, `admin-web/src/modules/auth/pages/auth.tsx`) & Customer Portal (`customer-web/index.html`, `customer-web/portal.tsx`)
19. Android app token alignment (`EmiDesignSystem.kt` updated with `EmiDensityMode`, `minTouchTarget`, `EmiRadius.xs`, parity comments)

## Key Bugs Discovered & Fixed During Migration

1. **Dark-mode contrast inversion:** Automated replacement mapped white text inside dark heroes/rail/primary buttons to `var(--color-surface)` (which turns dark in dark mode). Fixed via dedicated `var(--color-text-on-hero)`, `var(--color-rail-text)`, `var(--color-text-on-accent)`, and `var(--color-action-primary-fg)` tokens (`0` remaining contrast inversions).
2. **Legacy hardcoded density override in `retail.css`:** Removed stale `--control-height: 36px` / `--nav: 218px` overrides so `density.css` and `breakpoints.css` cleanly govern the entire app.
3. **Undefined CSS variable typo:** Fixed `var(--p-accent, var(--p-brand-600))` in `light.css` to `var(--p-brand-600)`.
4. **Static inline style cleanup:** Removed unnecessary inline styles across `main.tsx`, `device-financing.tsx`, `owner-qr.tsx`, `enrollment-scan.tsx`, `staff.tsx`, `auth.tsx`, and `customer-web/portal.tsx`.
5. **Startup theme flash:** Added synchronous `<head>` theme/density bootstrap scripts to both `index.html` and `customer-web/index.html`.
