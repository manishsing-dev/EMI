# Remaining Blockers & Owner Decisions Required

| ID | Priority | Category | Blocker / Decision | Action Required |
| --- | --- | --- | --- | --- |
| `DB-ADMIN` | P0 | Credentials | No database URL, service-role key, or Supabase Management API token configured | Inspect `supabase_migrations.schema_migrations`, take/restore-test staging backup (`OPS-02`), apply `000800`, `001200`, `001300`, `001400` |
| `OPS-01` | P0 | Prod Infra | Dedicated production domain, Supabase prod project, SMTP, and non-staging Firebase project | Provision separate production infrastructure before release builds |
| `OPS-02` | P0 | Backup/Restore | Automated encrypted backup & isolated restore drill not yet executed | Run and document restore drill reconciling counts and balances |
| `DEV-02` | P0 | External Approval | Official Google Device Lock Controller onboarding (Globetek / Trustonic) | Keep `ENABLE_REAL_RESTRICTIONS = false` and restriction ACK block in place until approved |
| `GOV-01` | P0 | Legal / Regulatory | Written Indian legal / RBI-2026 / DPDP Act signoff | Confirm KFS wording, late-fee policy, and optional recovery-location consent terms |
| `HW-QA` | P0/P1 | Physical Devices | `adb devices` shows **0** attached Android handsets | Execute `PHYSICAL_DEVICE_QA_GUIDE.md` across OEM hardware for both `in.emiguard.portal` and `in.emiguard.admin` |
| `SMS-OTP` | P1 | Staging Auth | Live staging Auth reports **`Phone enabled: false`** | Enable SMS provider + budget cap if phone-first OTP sign-in is required |
| `SIGNING` | P1 | Release Signing | Production release keystores/passwords for Customer & Admin apps not configured | Supply signing inputs in CI secrets for signed release APKs & AABs |
| `CLEANUP` | P2 | Owner Approval | `public/assets/aistudio/` (4 tracked screenshots, ~1.95 MB copied into `dist/`), 51 root `.log` files, deprecated `MainActivity.kt` & 3 codemod scripts | Confirm deletion approval (preserved untouched per rule #7) |
| `PW-E2E` | P2 | Test Runner | Windows sandbox blocks headless `msedge.exe` Crashpad named pipes | Run `npm run test:browser` in CI runner or outside sandbox |
