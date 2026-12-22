# EMIGuard Android Performance & Accessibility Report

## Design & Runtime Decisions
- **Zero new dependencies:** All 16 reusable fintech components and 19 vector glyphs (`EmiIcon`) are drawn natively with Jetpack Compose Material 3 + `Canvas` (no Lottie, no icon-font packs, no WebView).
- **Zero extra network calls on tab switches:** Switching between `Home`, `EMI`, `Payments`, `My Device`, and `Profile` reads cached in-memory `PortalState` only — backend `sync()` runs strictly on sign-in or explicit Refresh.
- **Stable memoization:** `remember(activeRecord)` and `remember(schedulePairs, paidTotal)` prevent redundant schedule recomputations during scroll/tab transitions.
- **Adaptive layouts (`BoxWithConstraints`):** Constrains width smoothly (`<= 680dp` medium / `<= 820dp` expanded) and switches to a **2-column summary layout at `>= 600dp`** for tablets/foldables.
- **Unmeasured runtime metrics (honest disclosure):** Cold-start latency, frame-drop/jank histograms, and battery drain profiling require a connected physical device or AVD emulator (none attached during this session).

## Accessibility Checklist
- [x] Minimum **48dp** touch targets on bottom navigation, header icon buttons, primary buttons, and profile rows.
- [x] Semantic `heading()` annotations and `contentDescription` on icon-only controls.
- [x] Non-color status indicators (`EmiStatusIndicator` pairs icon + label + soft semantic background).
- [x] English (`values/`), Hindi (`values-hi/`), and Gujarati (`values-gu/`) string resources updated for navigation destinations.
- [x] Complete **Light**, **Dark**, and **System** themes with high-contrast typography.
- [ ] TalkBack walkthrough & dynamic font scaling check on physical hardware *(pending device availability)*.
