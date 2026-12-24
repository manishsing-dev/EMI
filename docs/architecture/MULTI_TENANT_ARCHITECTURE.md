# Multi-tenant architecture proposal

Retain `shops.id` as the canonical company ID. The core migration already keys memberships, devices and finance records to it. Use corporate-facing names in new API contracts and UI. Keep one corporate profile/settings record keyed to that ID and require approved registration plus corporate mode for corporate access. The existing model alone cannot provide the new lifecycle and access boundaries.

```mermaid
erDiagram
    COMPANY ||--o{ MEMBERSHIP : authorizes
    COMPANY ||--o{ BRANCH : contains
    BRANCH ||--o{ DEPARTMENT : contains
    DEPARTMENT ||--o{ TEAM : contains
    TEAM ||--o{ EMPLOYEE : organizes
    COMPANY ||--o{ ASSET : owns
    ASSET ||--o{ ASSIGNMENT : records
    EMPLOYEE ||--o{ ASSIGNMENT : receives
    ASSIGNMENT ||--o{ ACKNOWLEDGEMENT : binds
    DOCUMENT_VERSION ||--o{ ACKNOWLEDGEMENT : records
    ASSET ||--o{ ENROLLMENT : authorizes
    COMPANY ||--o{ ENTITLEMENT : allocates
    ENTITLEMENT ||--o{ RESERVATION : holds
    ENROLLMENT ||--o| DEVICE_IDENTITY : activates
```

- **Platform control plane:** Applicant and platform sessions are separate from tenant routes. Only restricted platform actions can review applications, activate companies and allocate seats. Support grants name company, permissions, reason, approver and expiry. Company suspension blocks admin access and new enrollments while preserving managed phone state and safety operations.
- **Company workspace:** Reuse settings, employees and assignment history where compatible. Add meaningful organization units, roles, notifications and corporate asset identity. Allow unassigned assets and employees during setup. Composite tenant keys enforce all relationships including branch, department, team and manager. Publish and acknowledge immutable document versions, and version effective policies.
- **Device plane:** Separate device principal from human session, tokenize onboarding and bind subsequent credential to one enrollment generation. Only return minimal assignment, policy, notices and commands. Provider adapters report capabilities including ownership mode and distinguish delivery from verified state. Define a lost-device view with support and asset reference only.
- **Data plane:** Database RLS, secured RPCs and Edge workers check tenant, scoped permission and lifecycle state. Tenant cache keys include company and principal scope; invalidate on logout, switch and permission change. Private file authorization checks object-level metadata. Audits include actor, scope, reason, result and correlation ID with sensitive fields redacted.
- **Provider direction:** Evaluate approved EMM or authorized Android Management API for new enrollment. Treat existing self-managed DPC and Android Device Policy as distinct paths. Keep the legacy cohort operable during validation and choose an explicit migration strategy per ownership model and OEM. [Android Enterprise provisioning](https://developers.google.com/android/management/provision-device)
