# Device-side permission and consent review

The existing Permissions & setup screen is used by both the corporate and customer Android app. It now reads local Android evidence and separately describes company-managed enrollment, local readiness checks and optional permissions. The pure `PermissionReadiness.kt` classifier is shared by the screen and JVM tests.

- An installed app's declared permissions, supported hardware and granted/denied states are distinct. Unknown/failed evidence is not a successful check. Notifications also require the OS notification setting. Standard app settings allow users to review or revoke optional camera and foreground location permissions; the screen never silently grants a permission. No camera or location collection starts from the checklist. Corporate background location is displayed read-only where applicable; no new request or grant path is added. The installed manifest is checked for photo/media/file/microphone permission declarations; none are added.
- A locally observed company enrollment reference is not proof of a current server assignment, consent or a successfully applied policy. The company notice row is explicitly unverified by local checks; employee notice and recovery-request approval remain separate. A camera permission does not override a company camera restriction.
- Local readiness labels distinguish observed state from runtime grant. Recent successful background checks age out after 30 minutes; a missing, failed, or malformed probe cannot count as ready. Local checks refresh on resume, relevant preferences, connectivity and bounded foreground timing. The power setting links to Android's standard review screen, rather than prompting for an exemption from this checklist.
- No change to manifest, server, remote commands, policy enforcement, lock/FRP/release behavior or data collection. No device is enrolled, inspected, modified or contacted for development. Per-model hardware verification remains separate.

Tests: `PermissionReadinessTest.kt` exercises missing/unsupported/denied/granted/unknown, dual notification gates and historical sync; `tests/safety-guard-android-fix.test.ts` checks integration text and the manifest/opt-in boundary. The Gradle development debug build uses a synthetic .invalid backend, no Firebase configuration and real restrictions disabled. A build is not a real handset or permission-interaction test.

Local verification on this source:
- 158/158 Node regression tests passed.
- Android Gradle 8.13 / AGP 8.13.1, JDK 17 and official Android SDK 36: `testDebugUnitTest assembleDebug` passed in both corporate and retail profiles, 76 JVM tests in each (three new permission classifier tests).
- Inspected both built APK manifests and debug flags: real restrictions disabled, push disabled, synthetic backend. Corporate retained its existing background-location declaration; retail did not contain it. Neither added photos/media/microphone access.
- No emulator or physical handset exercise, signed production APK, live command delivery, employee data, or hardware recovery test.
