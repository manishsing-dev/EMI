# 07 — Android Capability Audit

**Package:** `in.emiguard.portal` · **Version:** `0.18-shivam` (versionCode `18`) · **SDK:** `minSdk 26` / `targetSdk 36` / `compileSdk 36`  
**Build Verified:** `dist-android/EMIGuard-debug.apk` (`11,797,662 B`), Debug v2 signature verified, SHA-256 matches `.sha256` (`72535950452E3082F4E6F3D75372FD724CEE2B2BC5E123620C67E0521F03D8FF`).  
**Unit Tests:** `27/27` passed (7 JVM suites). **Lint:** `0` errors, `71` warnings.  
**Physical Devices Attached (`adb devices`):** **`0`** — All hardware capabilities are **NOT VERIFIED on physical devices**.

## 1. Permissions Audit (`AndroidManifest.xml` vs Docs)

| Permission | Declared? | Used By | Privacy / Compliance Note |
| --- | :---: | --- | --- |
| `INTERNET` | Yes | `PortalRepository.kt` | Required |
| `ACCESS_NETWORK_STATE` | Yes | `DeviceSyncJobService.kt` | Required |
| `RECEIVE_BOOT_COMPLETED` | Yes | `JobInfo.setPersisted(true)` | Required for persisted sync job |
| `POST_NOTIFICATIONS` | Yes | `DeviceRingManager.kt`, alerts | Required (Android 13+) |
| `CAMERA` | Yes | `QrScannerOverlay.kt` (Camera2+ZXing) | **`required=false`**; **missing from `SECURITY.md:20`** |
| `VIBRATE` | Yes | `DeviceRingManager.kt` | **Missing from `SECURITY.md:20`** |
| `ACCESS_COARSE_LOCATION` | Yes | `DeviceLocationHelper.kt` | **Contradicts `README.md:3`, `SECURITY.md:20`, KFS, HI/GU strings!** |
| `ACCESS_FINE_LOCATION` | Yes | `DeviceLocationHelper.kt` | **Contradicts `README.md:3`, `SECURITY.md:20`, KFS, HI/GU strings!** |
| `WAKE_LOCK` / `C2DM RECEIVE` / dynamic | Merged | Firebase Messaging | Added by `firebase-messaging:25.0.1` |
| `ACCESS_BACKGROUND_LOCATION` | **No** | — | Background `JobService` GPS calls blocked/throttled on Android 10+ |
| Contacts / SMS / Call Log / Storage / Photos | **No** | — | Cleanly excluded |

## 2. Capability Matrix (Real vs Simulated vs Unsupported vs Unverified)

| Capability | Source File(s) | Implementation | Hardware Verified? | Key Issues |
| --- | --- | --- | :---: | --- |
| Customer sign-in (Email / Password) | `PortalRepository.kt`, `CustomerActivity.kt` | Real Supabase Auth API | Not verified | Live email reset unverified (`SEC-03`) |
| Customer sign-in (Phone OTP) | `PortalRepository.kt`, `CustomerActivity.kt` | Real Supabase Auth API | **Blocked** | Staging Auth has **`Phone enabled: false`**; dev charge note shown on UI |
| Agreement QR scanning | `QrScannerOverlay.kt` | Real Camera2 + ZXing (`480x480` polling 260 ms) | Not verified | Overlay sibling may bleed TalkBack focus |
| Manual agreement code entry | `QrScannerOverlay.kt`, `PortalRepository.kt` | Real RPC `redeem_customer_qr_link` | Not verified | 64-hex manual fallback works in unit/code audit |
| Activation QR / Enrollment | `EnrollmentState.kt`, `CustomerActivity.kt` | Real `borrower_status_by_token` + Keystore | Not verified | HTTP 401 bug bypasses State D (`PortalRepository.kt:335`) |
| Factory-reset DPC provisioning | `GetProvisioningModeActivity.kt`, `AdminPolicyComplianceActivity.kt`, `EmiguardDeviceAdminReceiver.kt` | Real `BIND_DEVICE_ADMIN` flows | Not verified | **Bug:** omits `enc_agreement_id_v1` in `saveProvisioningExtras` |
| Agreement info, Schedule, History, SAF JSON export | `EmiCustomerApp.kt`, `EmiComponents.kt` | Real backend RPCs + SAF | Not verified | Hardcoded `"simulated"` / `"Commercial locks disabled"` strings in release |
| Support, GRO contact & Emergency dialers (`112`/`100`/`108`) | `EmiCustomerApp.kt` | Real `ACTION_DIAL` intents + dispute RPC | Not verified | Good emergency preservation |
| Owner UPI QR payment sheet | `OwnerUpi.kt`, `EmiCustomerApp.kt:630-650` | Real ZXing UPI URI (no amount) | Not verified | `OwnerUpiTest.kt` passes (2/2) |
| Background sync (`JobScheduler`) | `DeviceSyncJobService.kt` | Real 15-min persisted job + wake | Not verified | OEM battery killers; `delivery.hashCode()` JobID collision risk |
| FCM opaque wake (`SyncWakeService`) | `SyncWakeService.kt` | Real `FirebaseMessagingService` | Not verified | `google-services.json` is `emiguard-staging` (unblocked in `preReleaseBuild`) |
| Battery & network reporting | `DeviceSyncJobService.kt` | Real `BatteryManager` + `ConnectivityManager` | Not verified | Clean |
| Remote Ring / Stop Ring | `DeviceRingManager.kt` | Real `MediaPlayer` + `Vibrator` + notification | Not verified | Boosts `STREAM_ALARM` without restoring; `prepare()` on UI thread |
| Remote Live Location (`LOCATE_DEVICE`) | `DeviceLocationHelper.kt`, `DeviceSyncJobService.kt` | Real `LocationManager` (no Play Services) | Not verified | **P0 Privacy/Consent/Disclosure gap**; passive mislabeled `"fused"`; blocked in background on Android 10+ |
| Local Lock / Unlock in `DeviceDiagnostics` | `CustomerActivity.kt:854-910` | **Real DPM (`simulatedOnly = false`)** | Not verified | **P0 Policy Bypass** — un-gated buttons bypass `ENABLE_REAL_RESTRICTIONS` & `DevicePolicyEngine`! |
| Commercial Restriction Enforcement | `FinancingProvider.kt`, `DeviceControlManager.kt` | **Placeholder contracts / disabled** | Blocked | Needs Google Device Lock Controller onboarding (`DEV-02`) |
| Offline HMAC Emergency Restore | `DevicePolicyEngine.kt` | Real HMAC-SHA256 (600s max, replay guard) | JUnit only | Use explicit `Charsets.UTF_8` (`lines 78,81`) |
| Keystore Hardware Key Binding | `DeviceIdentity.kt` | Local ECDSA P-256 only | Not verified | `signChallenge()` never called; fingerprint never sent to server |
| Permanent Release & `clearDeviceOwnerApp()` | `DeviceControlManager.kt`, `DeviceSyncJobService.kt` | Real DPM API + post-check + deferred ACK | Not verified | Doesn't cancel `JOB_ID=202609` or delete Keystore keys; `void_wrong_sale` ACK blocked by `#36:260` |
| Retailer Setup & Password Recovery | `RetailSetup.kt`, `PasswordRecovery.kt` | Real MFA-gated wizards | Not verified | Separate in-memory `PortalRepository()` |
| Offline Legacy Viewer (`MainActivity.kt`) | `MainActivity.kt` | Unregistered dead code | N/A | Candidate for removal/archival |
| Localization (`EN` / `HI` / `GU`) | `res/values*/strings.xml` (132/132/132 keys) | Complete keys, **34 unused** | Not verified | **HI/GU privacy strings still deny location**; newer Compose screens hardcoded in English |
| Covert Tracking / Reset Bypass | N/A | **Unsupported** | N/A | Correctly prohibited by OS & policy |

## 3. Release Build & Security Hardening Gaps

1. **No R8 / ProGuard** (`minifyEnabled`, `shrinkResources`, `proguardFiles` absent in `build.gradle:28-31`).
2. **Staging Firebase not blocked in `preReleaseBuild`** (`emiguard-staging` in `google-services.json`).
3. **No `network_security_config.xml` / certificate pinning** (uses system CAs + `usesCleartextTraffic="false"`).
4. **71 Android Lint warnings** (37 `UnusedResources`, 23 `UseKtx`, 2 `ObsoleteSdkInt`, 2 `InlinedApi`, 2 `QueryPermissionsNeeded`, 1 `ApplySharedPref`, 1 `MonochromeLauncherIcon`, 1 `AndroidGradlePluginVersion`, 1 `ModifierParameter`, 1 `DataExtractionRules`).
5. **Test gaps:** Zero unit tests for `PortalRepository` HTTP 401 behavior, `DeviceSyncJobService`, `DeviceControlManager`, `DeviceLocationHelper`, `DeviceRingManager`, `EmiguardDeviceAdminReceiver`, `CustomerViewModel`, or Compose UI.
