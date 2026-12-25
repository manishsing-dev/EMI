# EMIGuard Component Guidelines

All shared UI components are exported from `admin-web/src/design-system/index.ts`. Do not recreate buttons, inputs, tables, badges, or modals inside individual feature pages.

## Buttons (`Button`, `IconButton`)

- **Variants:** `primary`, `brand`, `secondary`, `outline`, `ghost`, `danger`, `link`
- **Sizes:** `sm`, `md`, `lg` (automatically scaled by active density mode)
- **States:** `loading` (shows spinner and sets `aria-busy`), `disabled`, visible `:focus-visible` halo
- Always provide an accessible `label` prop for `IconButton`.

## Form Controls (`Field`, `Input`, `Textarea`, `Select`, `MultiSelect`, `SearchInput`, `DatePicker`, `CurrencyInput`, `Checkbox`, `Radio`, `Switch`, `FileUpload`)

- Wrap inputs in `Field` for consistent labels, required indicators (`*`), helper descriptions, and `role="alert"` validation errors.
- Use `CurrencyInput` for rupee amounts (tabular numerals, right-aligned numeric readability).
- Keep duplicate-submission guards (`disabled={busy}` / `loading`) on every financial mutation.

## Data Display (`Card`, `StatCard`, `Badge`, `StatusBadge`, `DataGrid`)

- Use `StatusBadge` instead of custom colored pills; it pairs tone + icon + text so meaning never depends solely on color.
- Use `formatCurrency()` (Indian locale `en-IN`, paise → ₹) and `.ds-numeric` / `font-variant-numeric: tabular-nums` on all monetary and numeric columns.
- Use `DataGrid` (or legacy `Grid` wrapper in `admin-web/src/shared/components/grid.tsx`, which now delegates directly to `DataGrid`) for every tabular dataset.
  - Mark columns with `priority: 1 | 2 | 3` (`1` = always visible on mobile cards, `2` = tablet+, `3` = desktop only).
  - Mark financial/numeric columns with `numeric: true` for right alignment and tabular numerals.
  - CSV exports automatically neutralize formula-injection prefixes (`=`, `+`, `@`, `-`).

## Overlays (`Dialog`, `ConfirmationDialog`, `Drawer`, `BottomSheet`, `DropdownMenu`, `ActionMenu`)

- Use `ConfirmationDialog` for sensitive or destructive actions (voiding sales, removing access, device release).
- Native `<dialog>` provides Escape dismissal, backdrop click dismissal (disabled while `busy`), sticky header/footer, and `overscroll-behavior: contain`.
- Use `BottomSheet` for mobile filter panels and quick actions.

## Feedback (`AlertBanner`, `EmptyState`, `ErrorState`, `Skeleton`, `LoadingIndicator`, `Tooltip`, `ToastRegion`)

- Show `Skeleton` rows inside `DataGrid` while loading rather than blank flashes.
- Always offer a `Retry` action in `ErrorState`.
