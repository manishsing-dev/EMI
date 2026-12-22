# EMIGuard Android Design System (`ui/EmiDesignSystem.kt` & `ui/EmiComponents.kt`)

## 1. Brand & Semantic Color Tokens
- **Light Theme:** Warm off-white background `#F8F6F2`, white elevated surfaces `#FFFFFF`, charcoal text `#1A1F26`, brand orange accent `#D95314` (`#FFF0E7` soft), deep charcoal hero card `#1F242B`, neutral border `#E6E1D9`.
- **Dark Theme:** Deep charcoal background `#12161C`, layered dark surfaces `#1A2029` / `#232A34`, high-contrast text `#F4F2EE`, warm orange accent `#FF9254` (`#3B2419` soft), accessible semantic colors (`#6DD4A2`, `#FFC178`, `#FF958E`, `#8FBDF8`).
- **Appearance Modes:** `EmiThemeMode.SYSTEM`, `EmiThemeMode.LIGHT`, `EmiThemeMode.DARK` (persisted locally in `emiguard_ui_prefs`).

## 2. Spacing & Radius Scale
- **Spacing (8dp base / 4dp subdivision):** `xs = 4dp`, `sm = 8dp`, `md = 12dp`, `lg = 16dp`, `xl = 20dp`, `xxl = 24dp`.
- **Border Radius:** `sm = 12dp`, `md = 16dp`, `lg = 20dp`, `xl = 24dp`, `pill = 50dp`.

## 3. All 16 Reusable Components (`ui/EmiComponents.kt`)
`EmiTopBar`, `EmiBottomNavigation`, `EmiBalanceCard`, `EmiProgressCard`, `EmiInstallmentCard`, `EmiPaymentCard`, `EmiDeviceCard`, `EmiStatusIndicator`, `EmiPrimaryButton`, `EmiTextField`, `EmiBottomSheet`, `EmiEmptyState`, `EmiErrorState`, `EmiSkeleton`, `EmiSectionHeader`, `EmiSupportCard`.

## 4. Accessibility Standards
- Minimum **48dp** touch targets on interactive buttons, bottom navigation tabs, top-bar icons, and list rows.
- Non-color semantic status indicators (`EmiStatusIndicator` pairs icon + label + soft pill).
- Explicit `heading()` semantics on section headers and `contentDescription` on icon actions.
- Respects Android system font scaling and reduced motion (subtle `150–250ms` transitions only, no heavy animation libraries).
