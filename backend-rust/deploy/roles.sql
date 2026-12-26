-- Run only on an authorized target PostgreSQL instance after applying the
-- official EMIGuard migration chain and provisioning compatible Auth roles.
-- No passwords or live rows in this file. Set login credentials separately in
-- your secret manager. These are explicit operator-created least-privilege roles.
do $$
begin
  if not exists(select 1 from pg_roles where rolname='emiguard_readiness') then
    create role emiguard_readiness login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
  end if;
  if not exists(select 1 from pg_roles where rolname='emiguard_native_api') then
    create role emiguard_native_api login noinherit nosuperuser nocreatedb nocreaterole noreplication nobypassrls;
  end if;
end $$;
-- For PostgreSQL 16+, INHERIT FALSE prevents direct authenticated data access
-- until application code explicitly performs a transaction-local SET ROLE.
grant authenticated, anon to emiguard_native_api with inherit false, set true;
-- No table grants, no service role, no superuser. PostgreSQL catalog queries
-- used by readiness do not need access to tenants' business records.
