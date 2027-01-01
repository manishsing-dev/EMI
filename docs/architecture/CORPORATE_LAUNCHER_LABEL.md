# Corporate Android launcher label

Owner's approved working launcher name: **FleetAegis** (corporate only).
This change is intentionally limited to the shared Android application's
application label. It does not rename the public product, change package
identity, alter signing, or change enrollment, permissions, policies,
providers, device-admin receiver label, or any Android admin app identity.

| Build profile | Default | Hindi | Gujarati |
| --- | --- | --- | --- |
| corporate_mdm | FleetAegis | FleetAegis | FleetAegis |
| production (retail/family) | Family Guard | EMIGuard | EMIGuard |
| staging (non-corporate) | Family Guard | EMIGuard | EMIGuard |

The table describes the intended manifest/resource resolution. The validated
profile in `android-app/build.gradle` supplies a manifest placeholder for the
application label. The existing launcher activity has no independent label;
it inherits the application's label. The existing localized retail values are
deliberately untouched. The separate Android admin module is untouched.

Source-level regression: run
`node --test tests/corporate-launcher-label.test.ts`. It checks the explicit
corporate-only profile gate, application label and launcher inheritance,
and existing localized retail and Android admin labels.

Before release, use an already authorized SDK environment to compile isolated
restrictions-disabled debug variants, inspect the merged and packaged
manifest/labels for the three locales, and confirm that the existing package
ID and full permission list match the same profile before this patch.
No physical device or production environment is required for that label check.
The source regression is not a native APK or handset acceptance result.
