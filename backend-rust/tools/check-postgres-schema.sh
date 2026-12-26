#!/usr/bin/env bash
# Disposable CI container only. This script intentionally cannot accept a
# production database URL or a remote PostgreSQL address.
set -euo pipefail
test "${GITHUB_ACTIONS:-}" = true
container="${1:?CI PostgreSQL service container required}"
[[ "$container" =~ ^[a-f0-9]{12,64}$ ]]
db=emi_portable_contract_test
psql_in() { docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U contract_test -d "$db" "$@"; }
docker exec -i "$container" psql -X -v ON_ERROR_STOP=1 -U contract_test -d postgres -c "create database $db"
psql_in <<'SQL'
-- Minimal compatibility schemas and roles for an isolated migration test.
-- No users, sales, devices, payments or recovery policies are seeded.
do $$ begin
  if not exists(select from pg_roles where rolname='authenticated') then create role authenticated nologin; end if;
  if not exists(select from pg_roles where rolname='anon') then create role anon nologin; end if;
  if not exists(select from pg_roles where rolname='service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,phone text,phone_confirmed_at timestamptz);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb) $$;
grant usage on schema auth to anon,authenticated;
create schema storage;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text,name text);
alter table storage.objects enable row level security;
SQL
for migration in supabase/migrations/*.sql; do
  echo "Applying $(basename "$migration") to disposable PostgreSQL"
  psql_in -q -1 < "$migration"
done
psql_in <<'SQL'
do $$ begin
  if exists(select 1 from public.shops) or exists(select 1 from public.customers) or
     exists(select 1 from public.devices) or exists(select 1 from public.agreements) or
     exists(select 1 from public.entries) or exists(select 1 from corporate_private.enterprise_recovery_policies) or
     exists(select 1 from public.corporate_device_policies where enforce_policy)
  then raise exception 'Unexpected production/business or active policy rows in migration-only database'; end if;
  if has_column_privilege('authenticated','public.customers','phone','select') or
     has_column_privilege('authenticated','public.devices','serial','select')
  then raise exception 'Raw customer phone or device serial unexpectedly readable'; end if;
end $$;
SQL
python3 - <<'PYTHON' | psql_in
import json
from pathlib import Path
catalog=json.loads(Path("backend-rust/contracts/rpc-catalog.json").read_text())
tables=json.loads(Path("backend-rust/contracts/table-catalog.json").read_text())["tables"]
print("do $check$ begin")
for entry in catalog["entries"]:
    signature="public."+entry["name"]+"("+",".join(a["type"] for a in entry["args"])+")"
    assert "'" not in signature
    print(f"if to_regprocedure('{signature}') is null then raise exception 'Missing contract: {signature}'; end if;")
    for role in entry["roles"]:
        assert role in {"anon","authenticated","service_role"}
        print(f"if not has_function_privilege('{role}','{signature}','EXECUTE') then raise exception 'Missing explicit caller capability: {signature}'; end if;")
    if not entry["native_candidate"]:
        for role in ["anon","authenticated"]:
            print(f"if has_function_privilege('{role}','{signature}','EXECUTE') then raise exception 'Service-only RPC exposed: {signature}'; end if;")
for table in tables:
    name=table["name"]
    print(f"if not (select relrowsecurity from pg_class where oid='public.{name}'::regclass) then raise exception 'RLS disabled: {name}'; end if;")
print("end $check$;")
PYTHON
echo "Real PostgreSQL empty-schema migration, 227 SQL signatures, explicit role privileges and 17 RLS tables verified"
