# UI and UX audit

| ID | Module | Finding | Current status | Severity | Proposed solution | Dependencies | Acceptance criteria |
|---|---|---|---|---|---|---|---|
| U01 | Shell | `main.tsx:844–867` uses inline layout and sign-out, with corporate tabs below. Theme classes are inherited; corporate header has no theme control. | PARTIAL_NEEDS_WIRING | Medium | Shared AppShell, breadcrumb, tenant switcher and theme preference. | Tenant routes | Keyboard navigable, visible focus, responsive drawer. |
| U02 | Inventory | `corporate-mdm.tsx:79–92,439–468` uses device selection state and an enrollment QR action in the asset view. | REQUIRES_REFACTOR | High | Searchable inventory and one unified device detail. | Corporate asset API | URL preserves list state and actions show prerequisites and results. |
| U03 | Forms | Local state controls policy and settings defaults; consent has publish action, no history. | PARTIAL_NEEDS_WIRING | High | Saved values, dirty states, reusable forms and feedback, previews with privacy redaction. | Query API, version history | Reload preserves authoritative values and declines accidental overwrite. |
| U04 | Tables | Shared `admin-web/design-system/components/DataGrid.tsx` and tokens exist. Corporate employee/history/apps calls refresh together in `corporate-mdm.tsx:138–185`. | REQUIRES_REFACTOR | High | Bounded server-side results, contextual fetching, filter/sort URL, saved views and scoped export. | Back-end indexes/API | 100K fixture uses bounded responses and no duplicate fetch on a single navigation. |
| U05 | Companion | Corporate card lives in existing Compose customer UI; locked display controlled by `CustomerActivity.kt:448`. | REQUIRES_REFACTOR | High | Native Home, Device Information, Policies & Notices, Support. | Enrollment identity and disclosure | No financing terms, clear privacy information, no personal data on public lock view. |

## Proposed navigation

- **Platform** — Overview, Companies, Registration Requests, Licenses, Plans, Platform Administrators, System Health, Audit Logs, Support, Platform Settings.
- **Company workspace** — Overview, Employees, Devices, Enrollment.
- **Management** — Policies, Managed Apps, Consent & Agreements, Reports.
- **Organization** — Branches & Departments, Users & Permissions, Licenses, Company Settings.
- **System** — Activity & Audit Logs, Help & Support.
- **Device detail** — Overview, Assignment, Enrollment, Policies, Managed Apps, Consent, Command History, Audit History. Group permission-aware actions here with clear unavailable reasons and separate requested/verified status.

Company dashboard uses scoped counts for employees, inventory, assignment, online/offline, attention, enrollment, seats and acknowledgements. Provide quick actions for employee, asset, enrollment, assignment and invitation. Platform dashboard aggregates real company, application, license, enrollment, expiry, health and activity data. New tenants get a guided empty state.

Use semantic light/dark tokens for surfaces, text, action, focus, status, typography, spacing, radius, elevation and motion. Start with 240/64px sidebar, 56px header, 36–40px inputs, 44–48px rows and 44px touch targets. Standardize tables, filters, forms, uploads, overlays, steppers and loading/empty/error states. Validate at 1920/1440/1280/1024/768/430/390/360px in both themes, keyboard and mobile keyboard open. Corporate visual and network baselines require a seeded environment. Record per-route request counts/bytes, initialization time and render traces. Inspect slow tenant-filtered queries and verify indexes with staging query plans. Compare the same scenarios after changes.
