-- Read-only metadata for checking an existing staging project before a migration.
select
  current_database() as database_name,
  to_regclass('supabase_migrations.schema_migrations') is not null as has_history,
  (select count(*) from auth.users) as auth_account_count,
  (select array_agg(relname order by relname)
   from pg_class where relnamespace='public'::regnamespace
   and relkind in ('r','p','v','m','f')) as public_relations,
  (select array_agg(proname order by proname) from pg_proc
   where pronamespace='public'::regnamespace and proname in
   ('activate','schedule','check_entry','retail_snapshot','log_change','staff_list','set_staff')) as matching_functions,
  (select count(*) from pg_policies where schemaname='public') as public_policies,
  (select count(*) from storage.buckets) as storage_bucket_count;
