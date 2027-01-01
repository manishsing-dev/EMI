# FleetAegis / EMIGuard remaining release blockers

**Audit baseline:** `251e86d0cd72cdee60ef94b91221a0c8d24d3cae`, 2027-01-01. Hosted migration names match all 100 source files (102 history rows); this does not establish hosted runtime or production readiness.

| Priority | Gate | Required next evidence / approval |
| --- | --- | --- |
| P0 | Web/CI source remediation | Complete and combine local client-lifecycle, responsive browser timeout/cleanup, and explicit staging/production configuration fixes. Validate final exact candidate; no merge/deploy assumed. |
| P0 | Android native validation | Build, lint and test both current native applications using synthetic isolated configuration, then verify real-device UI. Compilation of an older revision is not current acceptance. |
| P0 | Company-owner setup | Owner-authorized company configuration, independent administrator approvals, employee disclosure/consent and appropriate device assignment/enrollment. No setup can be fabricated from an audit report. |
| P0 | Production configuration (`OPS-01`) | Separate approved backend/hosting, production notification config, secure secret delivery and controlled rollout. Do not deploy staging to production Pages. |
| P0 | Hardware recovery acceptance (`EMIA-006/007/021/031/033`) | Independently verified controlled tests on authorized spare stock-ROM devices, documented recovery/release and explicit device scope. Do not reset real employee devices as routine QA. |
| P0 | Restore and identity (`OPS-02`, `SEC-03`) | Isolated backup-restore drill, branch-level authorization and current real authentication delivery acceptance. |
| P1 | Evidence and database hygiene | Review stale evidence, unresolved migration/runtime discrepancies and advisor warnings individually; no index deletion, new grants, policy change or real user-data rewrite without scoped review and authorization. |
| P0 | External financing authorization (`EMIA-010/025`, `DEV-02`, `GOV-01`) | Separate qualified legal and official provider acceptance before enabling real consumer financing restrictions or real-money pilot. |
| P1 | Retail payments (`PAY-01`) | Choose/approve payment provider and implement/verify signed gateway workflow before real automated payment activation; this is distinct from corporate readiness. |
