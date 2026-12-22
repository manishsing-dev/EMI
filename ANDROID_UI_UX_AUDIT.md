# EMIGuard Android UI/UX Audit (Baseline `main` @ `9b22a16`)

## Environment & Launch Limitation (Honest Disclosure)
- **Physical device / AVD check:** `adb devices` returned **no connected devices** and `emulator -list-avds` returned **no configured AVDs** on the build workstation.
- Per audit rules, **no emulator screenshots were fabricated**. Before/after visual verification requires an authorized spare Android phone or configured AVD.

## Complete Existing Android Project Structure
- `AndroidManifest.xml` — Launcher `.CustomerActivity`, `.EmiguardDeviceAdminReceiver`, `.DeviceSyncJobService`; only `INTERNET`, `ACCESS_NETWORK_STATE`, `RECEIVE_BOOT_COMPLETED`, and `POST_NOTIFICATIONS` (zero contacts/SMS/call-log/storage/GPS permissions).
- `CustomerActivity.kt` (689 lines prior to redesign) — Single scrollable `LazyColumn` combining sign-in, agreements, diagnostics, emergency unlock, and DPC sync.
- `MainActivity.kt` (130 lines) — Legacy offline `EMIGuard-demo-1` JSON statement viewer (unregistered in launcher).
- `PasswordRecovery.kt` (130 lines) — 5-step email/OTP/MFA/password reset flow.
- `RetailSetup.kt` (188 lines) — Owner AAL2 QR registration flow.
- `res/values/strings.xml`, `values-hi/strings.xml`, `values-gu/strings.xml` — Existing English, Hindi, and Gujarati localization.

## Key UI/UX Issues Identified (Screen-by-Screen)
1. **Customer Dashboard / Agreements (`CustomerActivity.kt`):** Stacked multi-agreement wall with no navigation tabs, forcing users with 2+ loans (e.g., `galaxy` + QA agreement) to scroll through dense text cards.
2. **Visual Hierarchy:** Generic default Material buttons/outlined cards with harsh contrast jumps; balance, progress, due date, and payment instructions lacked fintech clarity.
3. **Device / Technical Terminology Exposure:** Showed developer-facing compliance codes and inline buttons mixed directly with borrower repayment info.
4. **No Bottom Navigation or Adaptive Tablet Layout:** Phone-only single column; tablets stretched cards edge-to-edge.
5. **No In-App Theme Switcher or Onboarding Help:** Followed system theme only; zero in-app "How to Use EMIGuard" guidance.
6. **Touch Targets & Semantics:** Several inline links/buttons lacked explicit `48dp` minimum height and accessibility headings/content descriptions.
