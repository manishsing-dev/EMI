# Corporate native workspace — read-only stage 2B

Incremental extension after the stage 2A dedicated workspace.
The Android administrator offers these additional authorized views:

- **Employees:** the existing `corporate_search_employees` endpoint
  (50 displayed per page, 51-row lookahead), filters all/active/offboarded,
  employee name, code and active/offboarded record state. No contact fields.
- **Assignments:** existing `corporate_inventory_page` with assigned filter,
  25 displayed per page, permitted employee code, recorded enrollment state.
  Selected asset opens the existing `corporate_saas_asset_history` endpoint
  (latest 50 records). The request is only allowed for an asset in the
  current authorized assignment page; assignment and return chronology are
  validated. Null return timestamp is described as no return recorded.
- **Activity:** existing `corporate_recent_activity` endpoint, bounded latest
  30 ordered server-recorded action types and occurrence timestamps. No
  actor/resource IDs displayed; no claim of current device activity.
- **Support:** existing current case list, latest 50 authorized entries,
  summary counts and anonymous case-number/status/updated-at metadata
  (case numbers are page ordinals, not persistent case references).
  No subjects, body, contact information or replies retained/displayed.

All views use the same compact, role-specific tabs/cards and explicit
load/retry/empty states. The existing company owner, current authorized
workspace, MFA and server permission checks remain authoritative. History
evidence cannot cross the active assignment page, company or selected asset.
Raw JSON is projected through an explicit per-section field allowlist before
it enters view state. Existing RLS, endpoints, permissions, device control,
application identity, retail/branch/workflow and production are untouched.

Verification: three native source gates; full local Node suite and eight
pure Kotlin tests against actual scope/projection source and synthetic model
fixtures. Kotlin 2.1.20 and JUnit 4.13.2 artifacts were downloaded from official
Maven and checksum checked in stage 2A. Android SDK/Compose build, real-device
rendering and hosted authentication remain unverified.
