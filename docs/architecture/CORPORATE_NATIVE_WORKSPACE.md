# Native corporate workspace — read-only stage 2

The Android administrator now routes a selected explicit corporate workspace to a
dedicated FleetAegis display instead of the retail sales workspace. Retail and
branch navigation remain unchanged. The existing authorized workspace still
must be established, and the company-level owner/MFA checks are retained.

- Overview uses the existing authorized aggregate summary (including employee
  and assignment counts when permitted).
- Fleet shows asset tag, display name, assignment state, enrollment state;
  read-only server filters and 25-row cursor pages. It deliberately discards
  employee codes and license details.
- Compliance shows the bounded 50-row report projection: asset, enrollment,
  provider receipt status and notice acknowledgement. Evidence is timestamped,
  not represented as live device state. Exceptions filter supported.
- Support shows only counts from the bounded latest 50 company cases, not
  conversation content, names or details. Existing web remains the place to
  manage cases.
- Existing read-only RPCs only. No client permissions, server RLS, schema,
  device actions, mutations, APK identity, or credentials changed. Scope and
  filter/cursor are attached to the result; changes invalidate foreign
  evidence, and mismatches are never rendered. Denied calls do not produce
  zero-result success. Missing workspace shows a retry rather than retail tabs.
- The dedicated view preserves company switching, sign-out and theme choices.

Verification: 187 Node source/SQL tests passed (including two new route and
scope gates). Four Kotlin JUnit tests passed using official checksum-verified
Kotlin 2.1.20 compiler and JUnit 4.13.2, compiling the real scope and projection
sources against minimal synthetic Android-model fixture interfaces. This does
not compile Android Compose screens or the actual Android networking model.
Native SDK is not installed; Android build, emulator rendering, physical
acceptance and authenticated real-company use remain unverified.

Remaining: direct employee directory, assignment history details, audited
activity page, full support inbox and additional reporting are distinct
native workflows not added here. No new permissions or control commands.
