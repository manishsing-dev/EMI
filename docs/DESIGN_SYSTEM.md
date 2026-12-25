# EMIGuard Design System

EMIGuard uses a unified, centralized, three-layer design-token architecture adapted to the repository's Vite + React 19 + TypeScript + vanilla CSS stack.

## Goals & Principles

- **Single Source of Truth:** All visual styling derives from `admin-web/src/design-system/`.
- **Enterprise Fintech Clarity:** High readability, compact desktop density by default, restrained brand accents (ember orange `#E8590C` light / amber `#FFBD52` dark), subtle hairline borders, layered shadows, and tabular numerals for financial figures.
- **Accessibility First:** Targets WCAG 2.2 AA contrast, visible keyboard focus rings, semantic roles, non-color status badges (icon + label + tone), reduced-motion compliance, and minimum 44px touch targets on mobile (`<= 768px`) regardless of desktop density.
- **Consistent Multi-Platform Language:** Web tokens map cleanly to Jetpack Compose Material 3 tokens in `android-app/src/main/java/in/emiguard/portal/ui/EmiDesignSystem.kt`.

## Directory Architecture

```text
admin-web/src/design-system/
  tokens/
    primitives.css      # Layer 1: Raw color scales, type, spacing, radii, shadows, motion, z-index
    semantic.css        # Layer 2: Purpose aliases + backward-compatible .app bridge variables
    components.css      # Layer 3: Component-scoped tokens (buttons, inputs, grids, cards, overlays)
    typography.css      # Standardized type hierarchy and .ds-numeric / .ds-amount helpers
    spacing.css         # 4px increment scale and layout rhythm variables
    breakpoints.css     # Reference breakpoints, safe-area insets, global overflow guard
    density.css         # compact (default), comfortable, spacious density modes
    motion.css          # Motion durations/easing, shimmer/spin keyframes, reduced motion
  themes/
    light.css           # Light theme semantic mapping
    dark.css            # Dark theme semantic mapping
  providers/
    theme.tsx           # DesignSystemProvider (light/dark/system + density persistence)
  components/
    Button.tsx          # Button, IconButton
    FormControls.tsx    # Field, Input, Textarea, Select, MultiSelect, SearchInput, DatePicker, CurrencyInput, Checkbox, Radio, Switch, FileUpload
    Feedback.tsx        # Badge, StatusBadge, AlertBanner, EmptyState, ErrorState, Skeleton, LoadingIndicator, Tooltip, Toast, ToastRegion
    Layout.tsx          # Card, StatCard, PageHeader, SectionHeader, Breadcrumb, Tabs, FilterBar, Pagination
    Overlay.tsx         # Dialog, ConfirmationDialog, Drawer, BottomSheet, DropdownMenu, ActionMenu
    DataGrid.tsx        # Reusable responsive enterprise DataGrid
  layouts/
    AppShell.tsx        # Centralized responsive app shell wrapper
  utilities/
    design-system.css   # Master CSS import + component/utility stylesheets
    format.ts           # Currency (en-IN), date (IST), mask, initials, CSV formula guard
  index.ts              # Barrel export
```

## Live Visual Reference

Open **More tools → Design system** inside EMIGuard (owner/dev mode) to inspect all tokens, palettes, typography, spacing, buttons, form controls, StatCards, DataGrid, overlays, loading states, empty/error states, theme switching, and density modes using synthetic sample data only.

The preview route is lazy-loaded (`design-system-preview` chunk, ~4.6 kB gzip) so it adds zero overhead to initial page loads.

## Automated Token Enforcement

Run:

```bash
npm run lint:tokens
```

This runs `scripts/check-design-tokens.mjs`, which enforces zero hardcoded hex or `rgb()`/`rgba()` literals outside Layer 1 primitives and documented exceptions (QR SVG encoder contrast & text metadata).
