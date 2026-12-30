# Safety Guard: separate enterprise recovery policy

This module is explicitly for **company-owned employee phones**, not retail EMI customer devices.

- Android code: `CorporateRecoveryPolicy.kt` owns enterprise FRP evidence, corporate recovery readiness, and removal of existing enterprise policy during a confirmed release.
- Existing feature flags: `config/device-restriction-config.json` defines ordinary Android policy profiles; do not turn on customer restrictions or edit generated files.
- GitHub YAML: builds and tests variants. It does not itself enforce Android device policy.
- Recovery readiness requires the corporate build AND a current server-verified corporate assignment/enrolled device credential, Device Owner, OS support, and actual policy evidence. The status is a report, never an instruction to restrict a phone. Consumer builds do not send corporate readiness.
- No asset is automatically enabled by the migration or development build. A policy is observed without including account identifiers in telemetry. Unsupported and failed queries are not successes. The API does not block hardware Recovery Mode itself.
- Before any later opt-in policy activation, independently verify device ownership, dedicated company account recovery arrangements, appropriate employee notice, authorized per-device policy, auditable administration and a tested permanent-release process. Do not place credentials in the APK, chat or repository. No policy may be inferred from a loan status, lost heartbeat or build type.
- Safe release continues to clear any pre-existing FRP policy belonging to this app, verify deletion, then relinquish Device Owner. It must not claim success if cleanup cannot be verified.

The existing development APK stays restrictions-disabled. Test on an owned spare phone, no wipe/lock tests on real assigned devices. [Android enterprise security reference](https://developer.android.com/work/dpc/security.html).

## Opt-in configuration and review flow

The additive migration `20261226043000_corporate_enterprise_recovery_policy.sql` creates a private per-assignment configuration (no seeded or enabled policies). On the corporate asset Capabilities tab a company owner with MFA can prepare a policy only for an active company assignment with accepted current employee notice. Two distinct verified corporate recovery account identifiers and explicit ownership confirmation are required; a different MFA company owner must approve. Only masked endings are returned to the administration UI. A currently authorized corporate enrolled-device credential can receive the approved configuration for its own assignment, never a retail token or pairing QR. Expired credentials, changed assignments, revised notice or requested release prevent any new policy activation. Disable is always available to authorized owner and actual cleanup status is separately reported.

The native module reconciles only in an explicitly corporate build with a server-verified corporate enrollment, Device Owner, API 30+, existing real-policy switch enabled and a separately approved policy. It does not apply on provisioning, boot, or debug/development CI, does not overwrite another configured enterprise policy, and never logs or caches recovery identifiers. Google Play Services is notified after setting or clearing an enterprise policy. A failed verification attempts to clear the newly configured policy. A permanent release still verifies enterprise policy removal before relinquishing Device Owner. Reapproval is necessary for changes; no automatic account rotation. A missing check-in is labelled unverified, not tampering; the financial record and release receipt are unaffected. Existing corporation-only controls stay unchanged.

**Deployment is separate:** apply the migration to an explicitly isolated, approved development environment, confirm the company accounts and independent approver, test the notice and recovery workflow on an owned spare API 30+ phone with support available, and only then decide whether real corporate policy activation is appropriate. No destructive tests on employee phones, no promises that firmware reset cannot succeed, and no use on retail financing phones. Zero-touch requires eligible reseller/OEM enrollment and remains an external prerequisite.

## Multi-brand dynamic controls

The second additive migration `20261226044000_corporate_dynamic_policy.sql` introduces explicit opt-in and a revision per company default or full per-asset override, without activating existing rows. Authenticated corporate enrolled-device policy retrieval checks current assignment and accepted employee notice. Consumer tokens return enforce=false and no corporate controls. The categorized owner UI uses existing tokens; it can explicitly turn controls off and set a 24–168 hour offline review threshold. Defaults are not automatically applied at boot. An unresolved recovery command or active lock tier is not overridden by standard policy synchronization.

| Feature from the requested spec | Implementation/evidence |
|---|---|
| Company and asset policy | 16 reversible controls: camera, screenshots, USB transfer, physical media, Bluetooth sharing, printing, unknown sources, hotspot, Settings reset, safe boot, debugging, add user, account modification, app controls, app uninstall, date/time configuration. OS result per control; failed or unsupported actions are never claimed verified. |
| Device capability inspector | Manufacturer/model/API, GMS observation, owner state and FRP prerequisites reported through the existing capability matrix, not a second data source. FRP prerequisite is not proof of support on every OEM. |
| Safe debug and development | Override real restrictions off in every debug build and separately signed original-development corporate variant; no physical control tests on debug devices. |
| Corporate production build | Separate corporateProductionRelease, explicit new production origin/key, signing and Firebase guards, manual artifact-only workflow. Retail production stays restrictions disabled. No deployment executed. |
| Reset recovery | Independently approved per assignment, API 30+, GMS present, actual corporate policy and explicit real-policy production configuration. Hardware key combinations remain outside Android control. |
| Offline review | Configurable 24–168 hours; no auto-release, payment or assignment alteration. Missing check-in is not proof of tampering. |
| Other requested controls | Wi-Fi setting lock, location setting lock, airplane mode, volume, arbitrary kiosk/allowlist, bootloader/OEM unlock, always-on VPN, password complexity changes and system-update policy are intentionally not enabled in this dynamic editor. Existing manual recovery/kiosk flows and legacy policy storage remain; additional managed-provider and emergency/recovery testing required rather than asserting unsupported controls work. |
| Enrollment and push | Preserve existing FCM/sync, authorized enrollment and boot behavior. No new pre-unlock or forced background kiosk. |
| Safe permanent release | Clear and verify controls applied by this module before owner release; remove an existing admin enterprise FRP policy and notify GMS. Old or unsupported devices remain recoverable. |
| Customer app | No corporate policy retrieval or activation in retail. Existing customer diagnostics and release unchanged. |
| Real handset review | Not yet run. Firmware reset, post-reset activation, and release behaviour cannot be confirmed by simulation or compile success. Company recovery accounts and independent owner approval are required. |

The application uses `build.gradle` (Groovy), not Gradle Kotlin DSL. GitHub workflows build artifacts, while `EnterprisePolicyManager.kt`, `CorporateRecoveryPolicy.kt` and the RPCs implement the policy boundary. No company policy is seeded or enabled by either SQL migration. All production endpoints still require explicitly supplied, different project configuration.

## Broad Android compatibility and readiness evidence

Treat **every manufacturer** by observed capabilities rather than brand-specific activation assumptions. The existing 14-manufacturer [device matrix](../../DEVICE_COMPATIBILITY_MATRIX.md) is an OEM classification and financing simulation matrix, not evidence for enterprise factory reset recovery. Enterprise acceptance is a separate per-model, per-firmware record: Samsung, Pixel, Motorola, OnePlus, OPPO, realme, vivo, iQOO, Nothing, Xiaomi, Redmi, POCO, Infinix, Tecno and other brands all start unverified for physical post-reset protection.

- Android 11/API 30+ and Google Play services are necessary for the current enterprise FRP path; an Android version or brand alone is insufficient. Older Android and devices without GMS are unavailable in this workflow. A custom ROM or unlocked bootloader is not acceptable as evidence of release-grade hardware reset resistance.
- The company recovery panel now expires the capability report locally as well as honoring the server freshness flag. Missing/invalid/future evidence, failed refresh, a released assignment or unsupported capability cannot be shown as current evidence. Approval confirmation is scoped to a specific revision, and independent review and existing server authorization remain in place. Disable remains available on the existing authorized path.
- A reported OS policy is explicitly labeled **reset untested**; physical acceptance requires a separately authorized company-owned spare stock-ROM handset and verified corporate recovery account access, not a simulation or normal lock check. Record OS/build, manufacturer/model, enrollment mode, OS policy observation and safe release outcome independently. Do not use this as proof for retail financed devices.

Verification uses strict synthetic report cases and Chromium against a mocked read-only API; no actual prepare/approve/disable command is exercised and no production device or database is contacted.
