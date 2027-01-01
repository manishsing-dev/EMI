# Corporate support inbox: scoped, reliable reads

The existing support SQL RPCs are authoritative. The web inbox uses the caller's existing company and platform authorization; it does not acquire new grants or add any support/diagnostic commands.

- Company, platform mode, and client replacement reset the entire inbox, including case selection and unsent local drafts.
- Case lists and messages are bound to the exact request identity (including refresh revision), so old messages never remain actionable during another conversation or scope load. Obsolete reads are aborted; their results are discarded even when transport cancellation is imperfect.
- Case list responses are capped at 50 and must match the requested company outside the existing authorized platform scope. Conversation responses are capped at 100, validate state, sender and timestamp fields and explicitly project only supported fields. Composite company/case identifiers prevent collisions in the platform list.
- Failure, loading and truly empty results are distinct. Retry is available without a page reload. Recent list/message limits are displayed; messages are shown chronologically within the latest bounded selection. Existing reply/diagnostic controls are not shown before that case's conversation is successfully loaded.
- Existing time-limited diagnostic UI is relocated, not expanded. No SQL or device-management policy changed.

Local contracts: synthetic two-company PostgreSQL fixtures test current MFA, role, company isolation and 50/100 limits. Browser regression tests use an isolated fake provider to check delayed switching, retries, missing/denied and malformed responses, and mobile containment without any mutations.
