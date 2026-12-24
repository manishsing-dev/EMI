# Role and permission matrix

Company grants apply only within active memberships and resource scope. Branch/department restrictions apply to all listed operations, including aggregates and exports. Blank authority is denied.

| Role | Organization and administration | Employee and asset permissions | Policy and consent | Reports and audit |
|---|---|---|---|---|
| Platform Super Admin | Review applications, lifecycle, plans, allocate/extend seats, manage platform administrators | Aggregate company usage | Platform terms and approved capabilities | Platform activity and aggregate usage |
| Platform Support Administrator | Granted time-limited company support session | Case-specific scoped resources | Case-specific diagnostics | Case and grant audit |
| Company Owner | Company settings, units, permitted invitations and roles, seat requests | Employee, assets, assignment and enrollment | Publish policy and disclosure; separately granted destructive actions | Company dashboard and scoped audit/export |
| Company Administrator | Company settings and units, delegated invites below grant ceiling | Employee and inventory administration | Manage policy and consent when explicitly granted | Company reports and assigned audit scope |
| IT Administrator | Device administration settings | Asset read, enrollment, supported commands with explicit grants | Policy and app management | Device and command reports |
| HR Manager | Assigned employee organizational scope | Employee create/update/offboard, assignment and acknowledgement read | Publish employee disclosures when delegated | Scoped employee reporting/export |
| Asset Manager | Assigned inventory scope | Asset create/update, handover, assignment, return and enrollment when delegated | Read effective policy and acknowledgement state | Scoped asset reporting/export |
| Department Manager | Assigned department only | Read scoped employees and assignments | Read policy and acknowledgement status | Scoped summary reports |
| Auditor | Read scoped admin metadata | Read records necessary to audit | Read versions and acknowledgement history | Read audit and separately approved export |
| Read-only Viewer | Read scoped profile | Read minimum authorized summaries | Read published notices | Read scoped dashboards |
| Employee | Own active assignment | Own enrolled device and acknowledgement only | Read and acknowledge required notices | Own handover or return receipt |

Grant permissions by capability and scope. Require fresh step-up for approvals, role changes, license allocations, protected exports, support access and destructive commands. Use separate platform staff memberships and audit their lifecycle. Enforce role ceilings, no self-approval and protected ownership transfer at the transaction boundary. HR offboarding and tenant suspension do not initiate destructive actions. Audit invited, accepted, revoked and denied administrative transitions without recording session credentials.
