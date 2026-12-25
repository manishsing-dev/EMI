# EMIGuard Theme Architecture

## Three Modes

1. **System (`system`)** — Default. Follows `prefers-color-scheme: dark|light` dynamically via `MediaQueryList` listener.
2. **Light (`light`)** — Crisp neutral canvas (`#F7F7F6`), pure white cards (`#FFFFFF`), obsidian navigation rail (`#191A1E`), ember accent (`#A83A06` / `#E8590C`).
3. **Dark (`dark`)** — Deep slate canvas (`#11161F`), elevated slate cards (`#1F2733`), obsidian rail (`#141519`), high-contrast warm amber primary accent (`#FFBD52`).

## Zero-Flash Startup

Both `index.html` and `customer-web/index.html` execute an inline synchronous bootstrap script in `<head>` before React mounts:
- Reads `localStorage.getItem("theme")` and `prefers-color-scheme`.
- Immediately applies `data-theme`, `data-theme-mode`, `data-density`, and `style.colorScheme` on `<html>`.
- Eliminates light-to-dark (or dark-to-light) flash on reload.

## Instant Switching & Persistence

`DesignSystemProvider` (`admin-web/src/design-system/providers/theme.tsx`) manages runtime state:
- Quick toggle button (`Sun` / `Moon`) in the top header bar.
- Full selector (`System default`, `Light theme`, `Dark theme`) + Display Density selector (`Compact`, `Comfortable`, `Spacious`) in **Settings** and the **Design system** preview page.
- Zero page reload required. All charts, DataGrids, dialogs, badges, forms, and surfaces update instantly via CSS custom properties.

## Android Parity

`android-app/src/main/java/in/emiguard/portal/ui/EmiDesignSystem.kt` mirrors `EmiThemeMode` (`SYSTEM`, `LIGHT`, `DARK`) and introduces `EmiDensityMode` (`COMPACT`, `COMFORTABLE`, `SPACIOUS`) with matching warm neutral / ember-amber / emerald / rose / cobalt semantic roles and `minTouchTarget = 48.dp`.
