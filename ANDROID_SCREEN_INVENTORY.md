# EMIGuard Android Screen Inventory

| Screen / Surface | Implementation | Status |
| --- | --- | --- |
| Sign-In / Welcome / Create Account | `CustomerActivity.kt` (warm card, rounded fields, `EmiPrimaryButton`) | **Redesigned** |
| Password Recovery | `PasswordRecovery.kt` (preserved, 5-step email/OTP/MFA/reset) | **Preserved** |
| Retailer QR Setup (Owner AAL2) | `RetailSetup.kt` (preserved, ZXing QR generation) | **Preserved** |
| Home Dashboard (Tab 1) | `ui/EmiCustomerApp.kt` (`EmiTopBar`, multi-EMI switcher, `EmiBalanceCard`, `EmiProgressCard`, 4 quick actions, `EmiDeviceCard`, next 3 EMIs, respectful overdue notice) | **Redesigned** |
| EMI Agreement & Schedule (Tab 2) | `ui/EmiCustomerApp.kt` (expandable terms, save agreement, dispute submission, full installment checklist) | **Redesigned** |
| Payments & Receipts (Tab 3) | `ui/EmiCustomerApp.kt` (manual verification notice, payment instructions bottom sheet, UPI deep link, `EmiPaymentCard` history + receipt download) | **Redesigned** |
| My Device & Support (Tab 4) | `ui/EmiCustomerApp.kt` (customer-friendly `EmiDeviceCard` without raw tokens, privacy pledge, `EmiSupportCard` with GRO + 112/100/108, diagnostics, Device Owner emergency unlock) | **Redesigned** |
| Profile, Appearance & Help (Tab 5) | `ui/EmiCustomerApp.kt` (System/Light/Dark switcher, `en`/`hi`/`gu` notice, **How to use EMIGuard** 8-topic sheet, notifications shortcut, version info, sign out) | **Redesigned** |
| Notifications & Notices Sheet | `EmiBottomSheet` triggered from top bar bell icon | **New** |
| Loading / Empty / Offline / Error States | `EmiSkeleton`, `EmiEmptyState`, `EmiErrorState` (never shows fake balances offline) | **New** |
| Legacy Offline Statement Viewer | `MainActivity.kt` (non-launcher `EMIGuard-demo-1`) | **Preserved** |
| Live Camera QR Scanner (in-app) | Not bundled in `android-app` (uses standard Android Enterprise setup QR / Web scanner) | **Not implemented / labeled honestly** |
