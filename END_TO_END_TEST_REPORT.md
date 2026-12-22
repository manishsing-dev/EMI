# EMIGuard End-to-End Test Report (`dev/master-continuation-p0`)

| Test Suite | Execution | Result | Coverage |
| --- | --- | --- | --- |
| `npm test` | Local PGlite + Node (`2026-12-22`) | **PASS (50/50)** | All 19 migrations, §11 financial scenario (`₹20,000 / ₹5,000 / 12% flat / 6 mo = ₹2,650 / ₹900 / ₹15,900`), `42725` overload guard, `EMIA-032` QR format separation & `jsQR` hash-fragment round-trip, Migration #18 compatibility registry, Migration #19 single-use QR sessions, guarantors, RBI-2026 rules |
| `npm run build` | Local Vite + TypeScript | **PASS** | `tsc --noEmit && vite build` clean |
| `tests/auth.mjs` | Local Playwright (Edge) + PGlite | **PASS** | Hosted auth simulation, New Sale Step 3 honest **`"Pending Scan"`** assertion (`EMIA-034`), agreement snapshot, KYC bucket access |
| `tests/browser.mjs` | Local Playwright (Edge) | **PASS** | Dashboard, Device financing, New Sale ad-hoc wizard, QR SVG, Customer Web import |
| `tests/learning-center.mjs` | Local Playwright (Edge) | **PASS** | All 7 viewports (`1920`, `1440`, `1280`, `1024`, `768`, `390`, `360px`), EMI math, QR SVG & `23505`, payment live sync, troubleshooting `13/13`, guided tour `Escape`, standalone offline `file://` HTML |
| `gradlew.bat testDebugUnitTest assembleDebug lintDebug` | Local Gradle + JVM | **PASS (19/19)** | `DeviceCompatibilityTest` 5/5, `DevicePolicyEngineTest` 7/7, `EmiFormatTest` 3/3, `PortalSessionLifecycleTest` 4/4 (encrypted session persist/restore, single-flight `Mutex` refresh, revoked token wipe, empty-session guard); Lint 0 errors / 59 warnings |

## Unexecuted Physical Tests (Honest Disclosure)
- **No physical Android device or AVD emulator attached.** Live camera QR scanning, reboot session persistence on physical hardware, OEM background/battery behavior, TalkBack walkthrough, and live email reset delivery (`SEC-03`, `EMIA-006`, `EMIA-007`, `EMIA-021`, `EMIA-031`, `EMIA-033`) remain pending hardware/live observation.
