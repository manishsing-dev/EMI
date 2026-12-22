# EMIGuard Controlled Pilot Release Checklist (`EMIA-010`, `EMIA-025`)

> **Status: BLOCKED for real consumer pilot** until external authorization and independent legal review are documented.

- [ ] **Android / Google / OEM Financing Authorization (`EMIA-010`):** Confirm enrollment in an officially authorized financing program (e.g., Android Enterprise / OEM financing partner) before enabling `EMIGUARD_ENABLE_REAL_RESTRICTIONS=true`. Note: standard Device Owner privileges alone do not constitute consumer financing authorization.
- [ ] **Independent Legal Review (`EMIA-025`):** Verify applicability of RBI Responsible Business Conduct Amendment Directions (effective Jan 1, 2027), NBFC/lending-partner licensing, interest/late-fee disclosure rules, and DPDP Act privacy obligations.
- [ ] **Borrower Consent & KFS:** Immutable Key Facts Statement + SHA-256 record + GRO contact details disclosed prior to loan activation.
- [ ] **Data Privacy:** Confirm zero contacts, SMS, call logs, photos, storage, or background GPS permissions in `AndroidManifest.xml`.
- [ ] **Manual Payment Clarity:** Verify borrower & staff screens clearly state UPI/cash payments are manually verified (no automatic payment gateway).
- [ ] **Live Staging Migrations (`EMIA-011`, `EMIA-023`):** Apply #14–#17 in order, reload PostgREST schema, and pass live smoke tests with fictional data.
- [ ] **Physical Device Recovery Matrix (`EMIA-006`, `EMIA-007`, `EMIA-021`):** Capture evidence across Samsung, Xiaomi/Redmi, Realme, Oppo, Vivo, Motorola, and Pixel devices.
- [ ] **Backup & Restore Drill:** Perform an isolated database restore test and verify balances, receipts, and audit history match.
