# FleetAegis / EMIGuard production readiness

**Audited source:** `main` @ `251e86d0cd72cdee60ef94b91221a0c8d24d3cae` (2027-01-01).

**Verdict: not ready for live corporate rollout.** A source merge, automated tests and migration history are necessary evidence, but do not establish a fully deployed, operational or hardware-verified product.

| Area | Verified / observed | Remaining acceptance |
| --- | --- | --- |
| Local tests | 190/190 Node tests passed at audited baseline; lint, typecheck, design token checks and demo build passed. | Re-run the exact final combined source candidate; browser checks must complete with bounded teardown. |
| Native apps | Corporate branding and read-only corporate admin views present in source. | Build/lint/test both current Android APKs with supported SDK and appropriate isolated profile; verify actual rendered UI, package and device behavior. |
| Supabase | 100/100 repository migration names matched across 102 hosted EmiLock history rows, including two split records. | Verify SQL bodies as needed, actual scoped RPC authorization and tenant isolation, isolated hosted integrations, backup/restore. No customer records or live writes verified by migration-history comparison. |
| Production/staging separation | Audit found the static Pages workflow can fall back to a staging origin; source-only remediation is in progress. | Explicit separate approved production/staging environments and configuration, fail-closed pipeline, safe staging artifact checks. No production rollout is implied. |
| Company operations | Read-only corporate workspace and recovery-policy screens implemented. | Owner-authorized enrollment, documented employee notice, independently verified owner approvals, company preferences and operational readiness. Do not infer consent or current OS state from old telemetry. |
| Physical reset record | Existing scoped recovery-status API supplies the latest owner-entered reset record. The local drawer candidate separates recorded result, policy-revision match, timestamp and stale/unknown readiness without adding commands or grants. | Actual controlled, authorized spare stock-ROM device acceptance, independently reviewed results and recovery/release verification. A recorded pass is not proof of resistance to every reset or model. |
| Production services | No production activation asserted. | Confirm separate approved backend and hosting, notification delivery, secret configuration, observability, recovery, support ownership and privacy/legal readiness. |
| Separate retail financing | Corporate feature verification does not confer retail financing approval. | Keep existing financing restrictions gated until qualified legal and official provider acceptance. |

Any source-only patch needs review before merge. Any live rollout, real data migration, company-user changes or physical reset tests need their own authorization and acceptance evidence.

See [Remaining blockers](REMAINING_BLOCKERS.md).
