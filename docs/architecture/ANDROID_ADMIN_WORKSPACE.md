# FleetAegis Android admin workspace selection

FleetAegis is the working product name. Existing application IDs, Gradle configuration, API endpoints, role permissions, schema, and launcher label are unchanged; this is a presentation and workspace-isolation improvement, not a production rebranding or new management feature.

- The account entry screen searches only memberships returned by the existing authenticated APIs. Search matches company name, branch, role, and company ID. It initially renders 30 choices; more can be revealed without an additional network request.
- Company ID, branch, and server-issued role jointly identify a selection. Exact duplicate membership rows collapse; conflicting rows for the same scope are not offered and the chooser explains the inconsistency. Companies with identical names show their distinct authorized IDs.
- The workspace header shows company, branch and role, with an accessible switch action on the main views. Changing workspace clears prior records, financial drafts, invitations and details before loading the next scope. The sale route is not restored across workspace or activity recreation; an authorized current workspace is required.
- A denied workspace refresh (HTTP 401/403 or permission/MFA rejection) clears the prior workspace and membership list before returning to the chooser. Network failures are not evidence of revocation; the last successful refresh remains labelled as such. Display and existing model checks require a matching verified workspace. Server-side authorization and RLS remain authoritative.

## Local acceptance — 2026-12-30

- Verified: native Gradle 8.13 / AGP 8.13.1 / JDK 17 / SDK 36 debug build (`testDebugUnitTest assembleDebug`), 45 JVM tests passed; seven new workspace tests cover exact identity, duplicate conflicts, search including 5,000 synthetic memberships, denied access classification, matching scope, and complete state clearing. All original admin JVM tests passed.
- Verified: 160 Node tests passed, TypeScript typecheck, design token and secret-literal audits. Debug APK manifest has Internet and the existing app-local receiver permission only; min SDK 26, target SDK 36. Synthetic invalid backend, no live authentication or production configuration.
- Untested: actual handset rendering, screen readers, rotation behavior in UI, real multi-company login, production server and stock-device reset protection. The debug APK is not a connected customer release. No new management capability is introduced by this change.

## Corporate overview — second accelerated round

The overview screen now offers a separate, on-demand, read-only company aggregate card in an explicitly corporate, company-level owner workspace. The membership query projects the existing management mode. Unknown/retail modes and branch workspaces do not show this card. The existing authenticated `corporate_workspace_summary` RPC remains the authority for corporate membership, MFA, company and permission checks; the app adds no privileges or mutation endpoints. It projects only asset, assignment, enrollment and employee counts. Missing permission, malformed or missing counts display as unavailable rather than zero. A summary is timestamped and is not proof of live device state. Workspace refresh, switch, logout or denied access clears prior summary evidence. Existing retail and device workflows remain unchanged.

Verified: 48 Android admin JVM tests passed and debug APK assembled (including all seven scope tests and three new aggregate tests); 161 Node tests passed, including the actual migrated PGlite corporate summary contract with two isolated synthetic companies, authorized owner count, cross-tenant denial, AAL1 denial, limited viewer field omission and anonymous denial. Typecheck, token audit and secret scan passed. Still untested: handset accessibility and rendering, authenticated HTTP/Rust proxy integration for this new screen, actual company records, and production deployment.
