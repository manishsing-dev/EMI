# 10 — UI/UX and Accessibility Audit

## 1. Web Admin (`admin-web/`) & Customer Portal (`customer-web/`)

### Strengths
- Clean token-based light/dark themes with pre-paint anti-flash script (`index.html`, `customer-web/index.html`) and `0` hardcoded color violations in `npm run lint:tokens`.
- Responsive `Dialog` / `Drawer` / `BottomSheet` primitives (`Overlay.tsx`).
- Clear separation of QR code kinds with inline warnings against scanning internal draft references.
- Zero `alert()` / `confirm()` / `prompt()` calls.

### Identified Usability & Layout Issues
1. **Repeated & fragmented `Release device` triggers:** Appears in 3 places inside `Agreement details` — Device tab (`device-financing.tsx:1430`), Actions tab Device ops (`main.tsx:2575`), and Actions tab Danger zone (`main.tsx:2660`). Consolidate into a single **Agreement Action Centre**.
2. **Stage-count label mismatch:** `main.tsx:2581` and `device-financing.tsx:1430` say **"5-stage release wizard"**, while `release-wizard.tsx` renders **6 stages** (`Review`, `Reason`, `Authorize`, `Process`, `Verify`, `Complete`).
3. **Unwired Refresh button in Release Wizard:** Stage 5 copy (`release-wizard.tsx:459`) tells users to *"tap refresh"*, but `refreshReleaseStatus()` (`line 136`) is never attached to any button.
4. **Overly dense Agreement Details modal:** 6 tabs + hero card + sticky pay bar + nested collapsible groups inside a single 2,843-line `main.tsx`.
5. **Hidden & duplicated route:** Returns page `15` is omitted from both primary and secondary nav (`main.tsx:830-831`) and reachable only from the Cash Receipt modal (`main.tsx:1711`), yet also mounted as a sub-tab under Sales (`3`).
6. **Dev page leaked to production owners:** Design System Preview (`page 16`, `main.tsx:833`) is visible to `owner` role in production builds.
7. **Stub & misleading labels:** `"Cancel agreement"` button (`main.tsx:2715`) only prints a notice; `returns.tsx:214` prints raw replacement device UUID instead of model/serial; `data-management.tsx` truncates lists at `.slice(0, 50)` without showing total count.
8. **Non-reactive viewport checks:** `main.tsx:1016` reads `window.innerWidth < 760` during render; `DataGrid.tsx` reads `matchMedia` only on initial mount.
9. **Inline style sprawl:** `101` `style={{}}` occurrences (`90` in `learning-center.tsx`, `4` in `charts.tsx`, `2` in `guided-tour.tsx`, `2` in `design-system-preview.tsx`).
10. **Customer web portal gaps:** Shows `"Offline demo file (unverified)"` tab even when Supabase is active (`portal.tsx:148`); no theme toggle button; `sw.js` falls back to admin `index.html`.

### Accessibility Gaps
- `main.tsx:1280`, `guarantors.tsx:450`, and `guarantor-portal.tsx:76` put `role="tablist"` on filter pill groups without `role="tab"` / `aria-selected`.
- `main.tsx:2492` (`sale-workspace-tabs`) places `role="tab"` inside `<nav>` with no `role="tablist"`.
- `DataGrid.tsx` column resize handle lacks keyboard controls.
- `main.tsx:1487` uses `<details>` summary for secondary navigation without clear landmark labeling.

## 2. Advanced Filtering Gap Summary

Across the 31 requested filter dimensions:
- **Working together (client-side inside `grid.tsx`):** Search text, Branch, Due status (7 pills), Enrollment status (5 options), Sorting, Column toggle/resize, Formula-safe CSV export.
- **Missing or incomplete across the app:** Device condition (`new`/`used`/`refurbished`/`replacement`), Manufacturer/Model facets (only in Compatibility), Online/Offline/Unknown device filter pills in Device Financing, Staff member filter, Date-range filter (only IST single date in Pulse), Exact Outstanding balance / Days-past-due range inputs, Open/Resolved filter on Disputes, On-screen Audit Log search/filter, **Saved filter presets (0 exist)**, and unified server-side pagination/filter counts.

## 3. Android App UI/UX & Accessibility

1. **Developer & contradictory copy exposed to customers:** `"SMS OTP uses Supabase Auth (charges apply once SMS provider is enabled)."` (`CustomerActivity.kt:592`), `adb shell dpm set-device-owner ...` (`line 774`), `"Read-only check..."` header above mutating lock buttons (`line 838`), and hardcoded `"simulated protection"` / `"Commercial locks disabled"` strings even in release builds.
2. **Broken Hindi/Gujarati UX:** Although `values-hi/` and `values-gu/` have 132/132 key parity, newer Compose screens (`EmiCustomerApp.kt`, `EmiComponents.kt`, `QrScannerOverlay.kt`, `ShivamBrand.kt`, `CustomerActivity.kt`) hardcode English strings — and `values-hi`/`values-gu/strings.xml:97,105` contain **outdated privacy statements denying location collection**.
3. **Touch target & focus:** `EmiPaymentCard` `"Receipt"` button uses `minHeight = 40.dp` (`EmiComponents.kt:369`, below 48dp recommendation); `QrScannerOverlay` renders as a sibling before `Scaffold` (`EmiCustomerApp.kt:77-88`), allowing TalkBack focus bleed behind the scanner overlay.
4. **Ring test UX:** `DeviceRingManager.start` boosts alarm volume without restoring it afterward and runs `MediaPlayer.prepare()` on the caller/UI thread.
5. **Design token drift:** `EmiDesignSystem.kt` uses `EmiGeneratedTokens.Spacing`/`Radius` only while hardcoding color/typography schemes that diverge from `EmiGeneratedTokens.Light`/`Dark`/`Type`.
