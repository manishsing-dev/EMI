# EMIGuard Remaining Blockers & External Gates

| Issue ID | Priority | Category | Blocker Description | Action Required |
| --- | --- | --- | --- | --- |
| `EMIA-010` / `DEV-02` | P0 | External Authorization | Official Google Device Lock Controller onboarding (Globetek / Trustonic) | Complete partner onboarding & sign commercial agreement before enabling `ENABLE_REAL_RESTRICTIONS=true` |
| `EMIA-025` / `GOV-01` | P0 | Legal / Regulatory | Independent Indian legal & RBI-2026 / DPDP Act compliance review | Obtain written legal signoff before real-money pilot |
| `EMIA-006`, `EMIA-007`, `EMIA-021`, `EMIA-031`, `EMIA-033` | P0/P1 | Hardware QA | No physical Android devices or AVD emulator attached to build machine | Execute `PHYSICAL_DEVICE_QA_GUIDE.md` across authorized spare devices (14 OEMs) |
| `OPS-01` | P0 | Production Infra | Dedicated production domain, Supabase prod project, SMTP delivery | Separate production hosting/environment from Mumbai staging |
| `OPS-02` | P0 | Backup & Branch RBAC | Isolated database restore drill + branch-level API restriction policy | Run backup restore drill and confirm reconciled totals |
| `PAY-01` | P1 | Payment Gateway | Online payment gateway webhook not integrated | Currently manual cash/UPI/bank verification; integrate signed webhook only when provider chosen |
| `SEC-03` | P0 | Live Auth Delivery | Live email reset link delivery & redirect check | Test real email delivery and expired reset link on staging |
