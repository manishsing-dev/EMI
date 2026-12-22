# EMIGuard Supabase Migration Report

**Project:** `zemqoiraiiuchmfukirf` (Supabase Mumbai — original PostgreSQL backend)  
**Total Ordered Migrations:** **19** (`20261220160209` → `20261222150000`)

## Live Staging Verification Results (`2026-12-22`)
| Check | Expected | Live Result | Status |
| --- | --- | --- | --- |
| `migration_10_exists` (`public.customer_document`) | `true` | **`true`** | **PASS** |
| `applied_migrations` (`schema_migrations`) | `19` | **`19`** | **PASS** |
| All `#12`–`#19` tables/functions (`exists_now`) | `9/9 true` | **`9/9 true`** | **PASS** |
| `rls_tables_enabled` | `13/13` | **`13`** | **PASS** |
| `complete_new_sale_overloads` (`42725` guard) | `2` | **`2`** | **PASS** |
| `ist_window` (8 AM–7 PM IST) | `f,t,t,f` | **`f,t,t,f`** | **PASS** |
| `imei_masking` (`imei1`, `imei1_tail`) | `f,t` | **`f,t`** | **PASS** |

See [SUPABASE_MIGRATION_GUIDE.md](file:///d:/Project%20Repos/EMI/SUPABASE_MIGRATION_GUIDE.md) for the full ordered migration table and safe rollback notes.
