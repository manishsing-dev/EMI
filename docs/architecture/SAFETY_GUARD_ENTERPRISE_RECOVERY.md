# Safety Guard: separate enterprise recovery policy

This module is explicitly for **company-owned employee phones**, not retail EMI customer devices.

- Android code: `CorporateRecoveryPolicy.kt` owns enterprise FRP evidence, corporate recovery readiness, and removal of existing enterprise policy during a confirmed release.
- Existing feature flags: `config/device-restriction-config.json` defines ordinary Android policy profiles; do not turn on customer restrictions or edit generated files.
- GitHub YAML: builds and tests variants. It does not itself enforce Android device policy.
- Recovery readiness requires the corporate build AND a current server-verified corporate assignment/enrolled device credential, Device Owner, OS support, and actual policy evidence. The status is a report, never an instruction to restrict a phone. Consumer builds do not send corporate readiness.
- Enterprise FRP is not newly enabled by this change. An active policy, if already managed by the admin, is observed without sending account identifiers. Unsupported and failed queries are not successes. The API does not block hardware Recovery Mode itself.
- Before any later opt-in policy activation, independently verify device ownership, dedicated company account recovery arrangements, appropriate employee notice, authorized per-device policy, auditable administration and a tested permanent-release process. Do not place credentials in the APK, chat or repository. No policy may be inferred from a loan status, lost heartbeat or build type.
- Safe release continues to clear any pre-existing FRP policy belonging to this app, verify deletion, then relinquish Device Owner. It must not claim success if cleanup cannot be verified.

The existing development APK stays restrictions-disabled. Test on an owned spare phone, no wipe/lock tests on real assigned devices. [Android enterprise security reference](https://developer.android.com/work/dpc/security.html).
