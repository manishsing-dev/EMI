# Hosted Supabase verification

The repository calls this environment staging. Supabase labels the configured project EmiLock production. The user confirmed applying 20261223001600 to this exact project. Earlier missing routes for 00800, 01200 and 01300 now deny anonymous requests with HTTP 401 / 42501. History already contained all three and the 01500 guard.

The direct database dry run timed out. Authorized Management API queries confirmed that only 01600 was missing and that the old private function contained an earlier ownership check. A transaction checked the previous function and history before replacing only the private redemption implementation and recording 01600. No reset, customer writes, invitation consumption or device actions were performed.

Post-deployment comparison verified all 43 versions with zero differences, exact migration SQL and exact function body. All seven signatures in supabase/customer-preflight.sql exist, deny anonymous execution and allow authenticated execution. Auth settings report email enabled and phone disabled. scripts/check-staging-customer.mjs checks settings and anonymous route denial only.

Aggregate checks found one pending customer invitation with no sale email, an existing linked account with verified email and an installment schedule. This is consistent with the local reproduction. No live customer session was used.

## Device capability follow-up

Hosted history still ends at 01600 with 43 entries. The active guard contains both commercial restriction checks. The backup listing returned no listed physical backup and PITR disabled. Recoverability is unverified. No hosted writes were made in this follow-up. The only pending active migration is 01700 void release eligibility. A concurrent restriction-enabling SQL draft with the same number was preserved outside the active migrations as a disabled file. Do not deploy that draft.
