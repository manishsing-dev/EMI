# Admin web redesign inventory

Inventory captured before the UI redesign. Checkboxes track the later visual, responsive, and keyboard review; they do not imply that business behavior should change.

## Routed pages and workspaces

- [ ] `#/` — Dashboard
- [ ] `#/` — Workers (customer directory)
- [ ] `#/` — Inventory
- [ ] `#/` — Allocating Assets & Gift Release
- [ ] `#/` — Collections
- [ ] `#/` — Disputes
- [ ] `#/` — Reports
- [ ] `#/` — Settings
- [ ] `#/` — Device Controls
- [ ] `#/` — Guarantors
- [ ] `#/` — Compatibility
- [ ] `#/` — Learning Center
- [ ] `#/` — Cash management
- [ ] `#/` — Push diagnostics
- [ ] `#/` — Payments
- [ ] `#/` — Returns & refunds
- [ ] `#/` — Design system preview
- [ ] Authentication — sign-in, verification, MFA/TOTP and recovery states
- [ ] `#/apply` — Company application and applicant MFA flow
- [ ] `#/agreement/:id` — Full-page agreement route
- [ ] Corporate MDM console — employee/device management component exists but is not mounted from `main.tsx`

## Existing tabs, filters, and section navigation

- [ ] Allocating Assets views: All sales; Security incidents; Returns & replacements
- [ ] EMI/sales filters: All; Coming up; Due in 7 days; Due today; Date passed; Completed; Hold
- [ ] Settings: Shop & Theme; Staff; Branches; Integrations; Data management
- [ ] Corporate Workspace: Branding; Company Setup; Team & Org; Compliance Reports; Support Cases
- [ ] Platform Super Admin: Overview & Keys; Company Applications
- [ ] Agreement sections: Overview; Payments; Device; Documents; Timeline (rendered as the agreement workspace tab group)
- [ ] Guarantors: All; Pending; Active/linked and other status filters
- [ ] Corporate MDM top-level sections: Assets; Employees; Controls; Branding & Lock Screen; Consent; Managed Apps
- [ ] Employee detail tabs requested for the redesign: Profile; Device; Consent; History (not currently implemented as tabs)
- [ ] Device detail tabs requested for the redesign: Overview; Controls; Apps; Commands; History (not currently implemented as tabs)
- [ ] Preserve tab/filter selection and entered form values while changing sections; maintain URL state where the existing route permits it

## Forms and data tables

- [ ] Auth: sign-in, registration/recovery, verification and MFA forms
- [ ] Application: applicant/company forms, review actions, registration documents, asset/employee/organization/support forms (19 `<form>` elements in `corporate-applications.tsx`)
- [ ] Staff: verified account ID, role and access-confirmation form
- [ ] Corporate MDM: employee create/edit; employee search; device assignment/reassignment/return; add-device wizard; remote-wipe confirmation; company policy; branding/lock-screen; consent; managed-app request
- [ ] Device Controls: device filter/list; per-device command and notice actions; enrollment setup; reason/eligibility inputs; audit/release controls
- [ ] Sales and agreements: new-sale wizard, customer/device/enrollment steps, payment/receipt, dispute, handover, return/replacement, registration, private documents, customer linking/removal
- [ ] Settings and administration: shop/compliance settings; branches; integrations; data management; compatibility; cash close; payments; returns; guarantors; archive/restore; push console; shifts
- [ ] Corporate SaaS: branding, company setup, team/organization, reports, support cases, platform seats/applications
- [ ] Tables/directories: customers, inventory, sales/EMI schedule, cash ledger, disputes, branch/staff, device controls/audit/assignment history, apps, guarantors, compatibility, payments, returns, shifts, reports, learning-center references, corporate applications/assets/employees
- [ ] For every table: review search, filtering, sorting, pagination/“show more”, selection/export, loading, empty, error, and narrow-screen presentation where supported

## Dialogs, drawers, confirmations, and wizards

- [ ] Main agreement dialog/full-page route
- [ ] New sale wizard
- [ ] Record payment; cash receipt; reverse payment
- [ ] Add customer; link customer account; remove customer access
- [ ] Add device; open Android registration; private documents
- [ ] Signed handover; record device return; return or replace device
- [ ] Open dispute; resolve dispute; collection alerts
- [ ] Archive/restore confirmation and restore panel
- [ ] Release and void wizards
- [ ] Corporate device onboarding/enrollment QR
- [ ] Remote wipe typed-asset-ID and reason confirmation
- [ ] Guided product tour and design-system overlays
- [ ] Corporate application and support/review flows

## State and behavior inventory

- [ ] Shared page states: loading, loaded, stale/live sync, retry/error, empty, success feedback, busy/disabled, permission-gated, filtered, searched, selected, paginated
- [ ] Auth/apply states: signed out/in, email verification, MFA required/enrolled, TOTP QR/manual key, recovery/error, application draft/submitted/reviewed
- [ ] Employee states: directory search, add/edit, active/inactive, save in progress, validation error, save failure/success
- [ ] Device states: selected/unselected, online/stale/offline, requested vs phone-confirmed lock, command queued/applied/failed, QR issued, assignment active/returned, notice eligibility, location/heartbeat, wipe challenge open/cancelled/queued
- [ ] Form states: pristine/dirty, required/invalid, focused, submitting, success/failure, confirmation before destructive actions, unsaved-changes warning
- [ ] Table states: loading/error/empty/results, sort/filter/search, selected rows, export, pagination, responsive scroll/card mode
- [ ] Appearance states: light/dark/system theme and compact/comfortable/spacious density

## Step 1 scope and approval gate

- [ ] Establish the requested jewelry-company token palette and shared design primitives without adding a UI framework
- [ ] Redesign only the employee form and device page
- [ ] Preserve all existing routes, Supabase calls, permissions, validation, and operational behavior
- [ ] Capture 360px and 1440px screenshots for the employee form and device page
- [ ] Stop for user approval before redesigning any other page

## Implementation note

The visible `Workers` page is a customer directory, and `Settings > Staff` manages account roles. The employee/device management UI described by the requested Profile/Device/Consent/History sections is in `CorporateMdmConsole`, which currently has no import or render call in the app. The routed `Device Controls` page instead renders `DeviceFinancing`. Confirm the intended mounted employee and device surfaces before changing navigation or routing.

## Current implementation and verification

- [x] Shared token-based application styling for the existing admin shell, forms, data tables, tabs, dialogs, and mobile navigation
- [x] Removed decorative gradients from the admin and auth styles
- [x] Captured the pre-compact Dashboard at 360px and 1440px in light and dark themes; Device Controls at 360px in light and dark and at 1440px in dark
- [x] Captured New Sale Wizard and Agreement Details at 360px and 1440px
- [x] Checked the pre-compact Dashboard and Device Controls at 320, 360, 390, 768, 1024, 1280, 1440, and 1920px; no page-level horizontal overflow observed
- [ ] Recheck the compact Dashboard at desktop and mobile sizes; the local headless Chromium renderer crashed before the dashboard mounted, so no new screenshots or viewport measurements were captured
- [x] Production build, lint, token scan, and typecheck pass
- [ ] Latest full test run: 54 passed and 19 failed at test-file setup; the previously diagnosed PGlite SQL migration BOM error remains outside this UI change
- [ ] Sign-in, `#/apply`, role-gated Super Admin and Corporate Workspace tabs were not available in the local demo for visual verification
- [ ] Employee MDM form remains unmounted; no route or permission changes were made to expose it
- [ ] Remaining page-specific keyboard and state-by-state visual checks are not complete
