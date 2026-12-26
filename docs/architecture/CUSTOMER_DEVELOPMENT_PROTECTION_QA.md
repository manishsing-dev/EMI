# Customer app — development protection and release verification

This change is a read-only diagnostics and safe permanent release improvement for the existing EMIGuard Android app. It does not activate real EMI restrictions, configure enterprise FRP accounts, silently enroll devices, or alter reset/recovery behaviour.

| Requirement | Existing or changed behaviour | Verification |
| --- | --- | --- |
| Device Owner | Android DevicePolicyManager owner query | Existing QA and status screen; physical handset pending |
| ADB, Safe Boot, factory reset | Observe the owner's real Android restriction bundle; false if inactive or unverified, distinguish unavailable and unknown in the local UI | Unit tests of evidence handling; OS evidence requires handset |
| Enterprise FRP | Read existing enterprise policy only on API 30+; active means enabled and at least one account, without transmitting account IDs | No claim that a hardware reset is blocked; older devices report unavailable |
| Boot | Existing post-unlock sync job and credential protection retained | No new pre-unlock kiosk; preserve emergency, support and recovery access |
| Permanent release | Remove existing admin-specific enterprise FRP policy when supported, verify removal before relinquishing owner, and report release only after owner removal | Pure cleanup tests, existing release tests; spare-device verification pending |
| Sync | Existing enrollment-authenticated capability JSON matrix gains booleans and observation statuses; no schema change | Local PGlite regression |
| APK | Signed development artifact for current development endpoint, restrictions disabled, same existing signing configuration; no publication | CI builds/tests/lint pending |

Android's settings reset restriction does not block recovery firmware and is not a universal hardware-reset defence. Official Android documentation: [UserManager](https://developer.android.com/reference/android/os/UserManager#DISALLOW_FACTORY_RESET), [FactoryResetProtectionPolicy](https://developer.android.com/reference/android/app/admin/FactoryResetProtectionPolicy), [DevicePolicyManager](https://developer.android.com/reference/android/app/admin/DevicePolicyManager).

## Non-destructive spare-device acceptance checklist

Use only a device owned and controlled by the tester, the existing development environment, and an authorized test account/assignment. Do not factory-reset a phone as part of this test, enable financing restrictions, add a shop FRP account, or change real agreements.

- [ ] Verify the APK signature/checksum and its Staging QA distribution before installing on a spare device; preserve the existing installed app/data and don't uninstall a managed device to make installation succeed.
- [ ] Sign in or sync an existing authorized test assignment. Check that network and credentials failures are reported separately.
- [ ] Open the app's Device Setup / actual OS state details. On an unmanaged device all four protection claims must be false or unavailable. On Android 9/10 enterprise FRP is unavailable. On API 30+ observe actual enterprise FRP state without modifying it.
- [ ] Reopen from Android Settings, refresh, and verify the status reflects actual OS data. Confirm no account identifier is displayed or reported.
- [ ] Verify app remains usable after normal reboot and emergency/support dialing remains accessible. No forced startup restriction or reset simulation.
- [ ] If an already-authorized spare-device release is due, verify recovery, current admin-owned enterprise policy cleanup and confirmed release acknowledgement; never trigger a live release solely to test this build.
- [ ] Check the existing authorized capability matrix, compare to observed device state. A successful network request alone is not proof of protection.
