# EMIGuard staging APK

The existing Android project builds a native Kotlin and Compose customer app. It uses the same Supabase database as the staff portal. The staging build is version 0.2-staging, application ID `in.emiguard.portal`, and requires Android 8.0 or newer.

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
3. Create and verify a separate Supabase email/password test identity, then copy its Auth user UUID. In the staff app, link that identity to the fictional customer by verified email and UUID.
4. Sign into the APK using that customer's email and password. Authentication tokens remain in memory and the app requires sign-in after process exit.

## Manual acceptance on the phone

- Confirm the reference agreement shows six installments totaling ₹15,900, with the expected device and shop.
- Post ₹100 in the web portal and tap Refresh on Android. Verify ₹15,800 outstanding and one payment with the correct reference. Reverse the test payment and verify ₹15,900.
- Sign in as a different fictional customer. Check that only their linked records appear. Remove access in the staff portal and refresh using the previously linked account.
- Check login failure, a disconnected refresh, logout, and English, Hindi and Gujarati using the phone's language settings.

The current Android slice covers sign-in, scoped statement retrieval, schedule and ledger display, refresh and logout. Account recovery, receipt and agreement downloads, in-app disputes, notifications, online payment, and full physical-device QA remain open.
