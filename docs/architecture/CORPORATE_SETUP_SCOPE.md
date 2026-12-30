# Company setup and administrator directory

The setup page now discards the previous company's entire onboarding, notices, member directory, invitation UI and local drafts when the company, role, client instance or refresh revision changes. Existing RPC and MFA permissions remain authoritative.

- Setup, notices and directory are independently loaded. Denials, malformed responses and empty states are not treated as success or current records; a clear refresh action recovers transient failures.
- Validate the actual onboarding shape, known notice types, safe positive counts and timestamps, known roles and bounded 100-member directory. No extra response fields are retained.
- Directory-dependent invitation and existing role-edit controls require a successful scope-specific directory load. After a role change, re-read the authoritative directory rather than assuming the mutation succeeded. Stale operation feedback, invitation links, scroll actions and downloaded inventory exports are ignored after the scope unmounts.
- Inventory CSV is explicitly limited to 1,000 rows by the existing RPC. At the limit, the UI warns that other assets may exist; it does not claim a complete export. Spreadsheet injection escaping is unchanged.

Verification uses synthetic data and the existing migrated role/MFA contracts. Local browser tests simulate delayed exports and company/role changes, denied and malformed responses, retry and desktop/mobile behavior without mutating any actual account, company or device.
