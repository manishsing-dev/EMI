# Company application and onboarding

## Public application

1. **Account:** Administrator name, official email/mobile, password confirmation through the auth flow, email verification and MFA. Rate-limit account and application submissions.
2. **Company:** Legal/display name, type and industry, relevant registration number or GSTIN, business contact, website and address. Logo is optional and private. Require supporting proof only when needed.
3. **Use and scale:** Employee and branch estimates, seat request, business purpose, company ownership declaration and authorized signatory.
4. **Terms:** Present versioned platform terms, privacy notice, corporate device agreement, acceptable use, ownership declaration, administrator duties and disclosure requirements. Store exact versions, timestamps and actor.
5. **Submit:** Create a stable reference and authenticated status screen. State flow is Draft → Submitted → Under Review → Approved or Rejected, with Additional Information Required returning to review after resubmission. Only a separately authorized, stepped-up reviewer can decide. Atomic approval links the applicant to one company and activates the approved entitlement. Retry preserves reference and avoids duplicate membership, tenant or grants.

## Approved setup

Persist progress per company with per-step validation and back navigation. Steps are profile, branches/departments/teams, authorized invitations, conservative device policy, employee disclosure, first employee, first asset and enrollment, then completion summary. Use side-effect-safe retries for invitations and enrollment. A setup administrator may save and resume, and completion shows unresolved external setup clearly. Pending/rejected applicants receive status access only. Suspension preserves existing phone state and recovery. Validate duplicate submissions, expired verification, interrupted setup, role escalation and company isolation in staging.
