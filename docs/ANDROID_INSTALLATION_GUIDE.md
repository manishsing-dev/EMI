# EMIGuard staging APK

The Android project builds a native Kotlin and Compose app with customer sign-in and a separate retailer setup flow. It uses the same Supabase database as the staff portal. The staging build is version 0.9-staging, application ID `in.emiguard.portal`, and requires Android 8.0 or newer.

## Build and install

Use JDK 17 and Android SDK 36 on the development machine. The Android build reads the HTTPS origin and publishable key from the ignored root `.env.local`. To point to another compatible backend, set `EMIGUARD_BACKEND_URL` and `EMIGUARD_PUBLISHABLE_KEY` before building. Keep administrator secrets outside the build environment.

From the workspace root, run:

```powershell
.\android-app\gradlew.bat -p android-app assembleDebug lintDebug testDebugUnitTest
```

Transfer `android-app/build/outputs/apk/debug/EMIGuard-debug.apk` to your test phone and open it. Android may ask you to allow APK installation from the app opening the file. Alternatively, use `adb install -r android-app/build/outputs/apk/debug/EMIGuard-debug.apk` on a USB-debugging-enabled test phone. The debug APK uses a development signing key. Use a separately managed release signing key for distribution.

## Prepare a test account

1. Apply the staging migrations in order, including `20261220161300_customer_portal.sql`.
2. Create a fictional customer and EMI sale as the verified shop owner.
3. In the staff portal, open **Customers**, choose **Link account** for the fictional customer, and save an invitation for their email address.
4. On Android, use **Create customer account** if the customer needs an account, verify the email in their inbox, then sign in. Authentication tokens remain in memory and the app requires sign-in after process exit.

## Recover a password

Use **Forgot password?** on the Android customer or retailer sign-in screen. Enter the code from the reset email, complete any enrolled authenticator check, then set a new password and sign in again. The staff portal uses a reset link opened in the same browser that requested it.

Hosted Android recovery requires custom SMTP and the [recovery template](../supabase/templates/recovery.html). In Supabase, configure and test SMTP under **Authentication → Emails → SMTP Settings**, then use that template under **Templates → Reset password**. Keep the email code and the staff reset link in the template. Check a fictional customer address outside the project team before relying on customer delivery.

## Manual acceptance on the phone

- Confirm the reference agreement shows six installments totaling ₹15,900, with the expected device and shop.
- Post ₹100 in the web portal and tap Refresh on Android. Verify ₹15,800 outstanding and one payment with the correct reference. Reverse the test payment and verify ₹15,900.
- Sign in as a different fictional customer. Check that only their linked records appear. Remove access in the staff portal and refresh using the previously linked account.
- Check login failure, a disconnected refresh, logout, and English, Hindi and Gujarati using the phone's language settings.

The customer dashboard includes repayment progress, installment and payment details, and JSON agreement and receipt downloads where issued records are available. Use **Device diagnostics** to view Android capability checks. In the staff portal, **Device financing** shows the repayment and enrollment review for financed devices. Provider authorization and physical-device financing verification are pending.
